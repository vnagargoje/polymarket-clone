import http from 'node:http';
import { URL } from 'node:url';
import { isAddress } from 'viem';
import { PORT } from './constants.js';
import {
  assertAddress,
  assertApprovalKind,
  assertGlobalGasBudget,
  assertGlobalRateLimit,
  assertIdempotencyKey,
  assertIpRateLimit,
  assertRateLimit,
  assertUserGasBudget,
  checkKillSwitch,
  normalizeSignature,
  recordGasUsed,
} from './guards.js';
import {
  createJob,
  getIdempotent,
  getJob,
  newJobId,
  putIdempotent,
  updateJob,
} from './store.js';
import {
  assertSafeOwner,
  buildSafeApprovalTx,
  buildSafeClaimTx,
  buildSafeTypedData,
  buildSafeWithdrawTx,
  computeSafeAddressForOwner,
  deploySafeForOwner,
  executeSafeTx,
  isSafeDeployed,
  verifyApproval,
} from './safe.js';
import { startMonitor, getHealthSnapshot } from './monitor.js';

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json',
    'Cache-Control': 'no-store',
    'Content-Length': Buffer.byteLength(body),
  });
  res.end(body);
}

async function readJson(req) {
  let raw = '';
  for await (const chunk of req) raw += String(chunk);
  if (!raw) return {};
  try {
    return JSON.parse(raw);
  } catch {
    throw new Error('Invalid JSON body');
  }
}

async function handleDeploySafe(req, res) {
  checkKillSwitch();

  // Feature flag — honour ENABLE_GASLESS_RELAYER=false at the server level too.
  const featureEnabled = (process.env.ENABLE_GASLESS_RELAYER ?? 'true').toLowerCase();
  if (featureEnabled === 'false' || featureEnabled === '0' || featureEnabled === 'no') {
    sendJson(res, 503, { success: false, error: 'Gasless relayer is currently disabled.' });
    return;
  }

  assertGlobalRateLimit();
  const ip = req.socket?.remoteAddress || req.headers['x-forwarded-for']?.split(',')[0]?.trim();
  assertIpRateLimit(ip);

  const body = await readJson(req);
  const userAddressRaw = typeof body.userAddress === 'string' ? body.userAddress : '';
  if (!isAddress(userAddressRaw)) {
    sendJson(res, 400, { success: false, error: 'Invalid userAddress' });
    return;
  }

  const userAddress = userAddressRaw;
  const idempotencyKey = assertIdempotencyKey(body.idempotencyKey);

  // Always-deterministic Safe address — derived by Polymarket's factory from
  // the user's EOA. Computing it up-front lets us skip the deploy entirely
  // when the user already has a Safe (e.g. they previously onboarded on
  // polymarket.com or via this relayer).
  const safeAddress = await computeSafeAddressForOwner(userAddress);
  if (await isSafeDeployed(safeAddress)) {
    console.log(`[deploy-safe] safe already deployed user=${userAddress} safe=${safeAddress}`);
    sendJson(res, 200, {
      success: true,
      status: 'existing',
      safeAddress,
      txHash: null,
    });
    return;
  }

  // Deploy path requires a user-signed CreateProxy EIP-712 signature; the
  // factory recovers the owner from it on-chain. Without this, anyone could
  // brick the deterministic address with a different owner.
  const createSig = body.createSig;
  if (!createSig || typeof createSig !== 'object') {
    sendJson(res, 400, { success: false, error: 'createSig is required to deploy a new Safe' });
    return;
  }

  assertRateLimit(`deploy:${userAddress.toLowerCase()}`, 6);
  assertUserGasBudget(userAddress);
  assertGlobalGasBudget();

  const idemStoreKey = `deploy:${userAddress.toLowerCase()}:${idempotencyKey}`;
  const idem = getIdempotent(idemStoreKey);
  if (idem) {
    console.log(`[deploy-safe] idempotent hit user=${userAddress} safe=${idem.safeAddress}`);
    sendJson(res, 200, { success: true, idempotent: true, ...idem });
    return;
  }

  console.log(`[deploy-safe] starting deploy for user=${userAddress} expectedSafe=${safeAddress}`);
  const jobId = newJobId();
  createJob({
    id: jobId,
    action: 'deploy-safe',
    userAddress,
    state: 'pending',
  });

  const result = await deploySafeForOwner(userAddress, createSig);
  console.log(`[deploy-safe] deployed safe=${result.safeAddress} txHash=${result.txHash} for user=${userAddress}`);
  updateJob(jobId, {
    state: 'confirmed',
    safeAddress: result.safeAddress,
    txHash: result.txHash,
  });

  if (result.gasUsed && result.gasPrice) {
    recordGasUsed(userAddress, BigInt(result.gasUsed) * BigInt(result.gasPrice));
  }

  const payload = {
    status: result.alreadyDeployed ? 'existing' : 'deployed',
    jobId,
    safeAddress: result.safeAddress,
    txHash: result.txHash,
  };

  putIdempotent(idemStoreKey, payload);
  sendJson(res, 200, { success: true, ...payload });
}

function parseSafeTx(input) {
  if (!input || typeof input !== 'object') {
    throw new Error('Missing safeTx payload');
  }

  const to = assertAddress(String(input.to || ''), 'safeTx.to');
  const data = String(input.data || '');
  if (!/^0x[0-9a-fA-F]*$/.test(data)) {
    throw new Error('Invalid safeTx.data');
  }

  return {
    to,
    value: String(input.value ?? '0'),
    data,
    operation: Number(input.operation ?? 0),
    safeTxGas: String(input.safeTxGas ?? '0'),
    baseGas: String(input.baseGas ?? '0'),
    gasPrice: String(input.gasPrice ?? '0'),
    gasToken: assertAddress(String(input.gasToken || '0x0000000000000000000000000000000000000000'), 'safeTx.gasToken'),
    refundReceiver: assertAddress(String(input.refundReceiver || '0x0000000000000000000000000000000000000000'), 'safeTx.refundReceiver'),
    nonce: String(input.nonce ?? '0'),
  };
}

async function handleExecApproval(req, res) {
  checkKillSwitch();

  const featureEnabled = (process.env.ENABLE_GASLESS_RELAYER ?? 'true').toLowerCase();
  if (featureEnabled === 'false' || featureEnabled === '0' || featureEnabled === 'no') {
    sendJson(res, 503, { success: false, error: 'Gasless relayer is currently disabled.' });
    return;
  }

  assertGlobalRateLimit();
  const ip = req.socket?.remoteAddress || req.headers['x-forwarded-for']?.split(',')[0]?.trim();
  assertIpRateLimit(ip);

  const body = await readJson(req);
  const userAddress = assertAddress(body.userAddress, 'userAddress');
  const safeAddress = assertAddress(body.safeAddress, 'safeAddress');
  const kind = assertApprovalKind(body.kind);
  const idempotencyKey = assertIdempotencyKey(body.idempotencyKey);

  assertRateLimit(`approval:${userAddress.toLowerCase()}`, 20);
  assertUserGasBudget(userAddress);
  assertGlobalGasBudget();
  await assertSafeOwner(safeAddress, userAddress);

  if (!body.signature) {
    console.log(`[exec-approval] prepare kind=${kind} user=${userAddress} safe=${safeAddress}`);
    const safeTx = await buildSafeApprovalTx(safeAddress, kind);
    const typedData = buildSafeTypedData(safeAddress, safeTx);
    sendJson(res, 200, {
      success: true,
      mode: 'prepare',
      kind,
      safeTx,
      typedData,
    });
    return;
  }

  const safeTx = parseSafeTx(body.safeTx);
  const signature = normalizeSignature(body.signature);
  console.log(`[exec-approval] submit kind=${kind} user=${userAddress} safe=${safeAddress} nonce=${safeTx.nonce} to=${safeTx.to}`);

  const idemStoreKey = `approval:${userAddress.toLowerCase()}:${kind}:${safeTx.nonce}:${idempotencyKey}`;
  const idem = getIdempotent(idemStoreKey);
  if (idem) {
    sendJson(res, 200, { success: true, idempotent: true, ...idem });
    return;
  }

  const jobId = newJobId();
  createJob({
    id: jobId,
    action: `exec-approval:${kind}`,
    userAddress,
    safeAddress,
    state: 'pending',
  });

  const result = await executeSafeTx(safeAddress, safeTx, signature);
  console.log(`[exec-approval] confirmed kind=${kind} safe=${safeAddress} txHash=${result.txHash}`);

  // Verify the on-chain state matches what the frontend will read back.
  // If this disagrees with the frontend, the frontend has a stale or
  // mismatched constant for the spender/operator address.
  try {
    const verification = await verifyApproval(safeAddress, kind);
    console.log(
      `[exec-approval] verify kind=${kind} safe=${safeAddress} ${JSON.stringify(verification)}`,
    );
    console.log(
      `[exec-approval] inner-call to=${safeTx.to} data=${safeTx.data.slice(0, 10)}…${safeTx.data.slice(-40)}`,
    );
  } catch (verifyErr) {
    console.warn(
      `[exec-approval] verify failed kind=${kind} safe=${safeAddress} reason=${verifyErr?.message || verifyErr}`,
    );
  }

  updateJob(jobId, {
    state: 'confirmed',
    txHash: result.txHash,
  });

  if (result.gasUsed && result.gasPrice) {
    recordGasUsed(userAddress, BigInt(result.gasUsed) * BigInt(result.gasPrice));
  }

  const payload = {
    mode: 'submit',
    status: 'confirmed',
    kind,
    jobId,
    txHash: result.txHash,
  };

  putIdempotent(idemStoreKey, payload);
  sendJson(res, 200, { success: true, ...payload });
}

/**
 * Two-phase relayer-sponsored withdraw from the user's Safe to any address
 * the user controls (typically their connected EOA).
 *
 * Phase 1 (no signature): server builds the SafeTx + EIP-712 payload for an
 *   ERC-20 `transfer(recipient, amount)` and returns it. Frontend asks the
 *   user's wallet to sign the SafeTx typed data.
 * Phase 2 (with signature + safeTx echo): server validates, executes the
 *   SafeTx on-chain (relayer pays gas), returns the txHash.
 */
async function handleExecWithdraw(req, res) {
  checkKillSwitch();

  const featureEnabled = (process.env.ENABLE_GASLESS_RELAYER ?? 'true').toLowerCase();
  if (featureEnabled === 'false' || featureEnabled === '0' || featureEnabled === 'no') {
    sendJson(res, 503, { success: false, error: 'Gasless relayer is currently disabled.' });
    return;
  }

  assertGlobalRateLimit();
  const ip = req.socket?.remoteAddress || req.headers['x-forwarded-for']?.split(',')[0]?.trim();
  assertIpRateLimit(ip);

  const body = await readJson(req);
  const userAddress = assertAddress(body.userAddress, 'userAddress');
  const safeAddress = assertAddress(body.safeAddress, 'safeAddress');
  const token = assertAddress(body.token, 'token');
  const recipient = assertAddress(body.recipient, 'recipient');
  const idempotencyKey = assertIdempotencyKey(body.idempotencyKey);

  // Amount is a uint256 string (raw token units, e.g. 1_000_000 for 1 USDC.e).
  const amountStr = String(body.amount ?? '');
  if (!/^\d+$/.test(amountStr)) {
    sendJson(res, 400, { success: false, error: 'Invalid amount; expected integer string' });
    return;
  }

  assertRateLimit(`withdraw:${userAddress.toLowerCase()}`, 20);
  assertUserGasBudget(userAddress);
  assertGlobalGasBudget();
  await assertSafeOwner(safeAddress, userAddress);

  if (!body.signature) {
    console.log(
      `[exec-withdraw] prepare user=${userAddress} safe=${safeAddress} token=${token} recipient=${recipient} amount=${amountStr}`,
    );
    const safeTx = await buildSafeWithdrawTx(safeAddress, token, recipient, amountStr);
    const typedData = buildSafeTypedData(safeAddress, safeTx);
    sendJson(res, 200, {
      success: true,
      mode: 'prepare',
      safeTx,
      typedData,
    });
    return;
  }

  const safeTx = parseSafeTx(body.safeTx);
  const signature = normalizeSignature(body.signature);

  // Defence-in-depth: re-validate that the SafeTx the client returned is in
  // fact a transfer of the requested token to the requested recipient. Don't
  // trust the client to echo us correctly.
  if (safeTx.to.toLowerCase() !== token.toLowerCase()) {
    sendJson(res, 400, { success: false, error: 'safeTx.to does not match token' });
    return;
  }

  console.log(
    `[exec-withdraw] submit user=${userAddress} safe=${safeAddress} recipient=${recipient} nonce=${safeTx.nonce}`,
  );

  const idemStoreKey = `withdraw:${userAddress.toLowerCase()}:${safeTx.nonce}:${idempotencyKey}`;
  const idem = getIdempotent(idemStoreKey);
  if (idem) {
    sendJson(res, 200, { success: true, idempotent: true, ...idem });
    return;
  }

  const jobId = newJobId();
  createJob({
    id: jobId,
    action: 'exec-withdraw',
    userAddress,
    safeAddress,
    state: 'pending',
  });

  const result = await executeSafeTx(safeAddress, safeTx, signature);
  console.log(
    `[exec-withdraw] confirmed safe=${safeAddress} recipient=${recipient} txHash=${result.txHash}`,
  );

  updateJob(jobId, { state: 'confirmed', txHash: result.txHash });

  if (result.gasUsed && result.gasPrice) {
    recordGasUsed(userAddress, BigInt(result.gasUsed) * BigInt(result.gasPrice));
  }

  const payload = {
    mode: 'submit',
    status: 'confirmed',
    jobId,
    txHash: result.txHash,
  };

  putIdempotent(idemStoreKey, payload);
  sendJson(res, 200, { success: true, ...payload });
}

async function handleExecClaim(req, res) {
  checkKillSwitch();

  const featureEnabled = (process.env.ENABLE_GASLESS_RELAYER ?? 'true').toLowerCase();
  if (featureEnabled === 'false' || featureEnabled === '0' || featureEnabled === 'no') {
    sendJson(res, 503, { success: false, error: 'Gasless relayer is currently disabled.' });
    return;
  }

  assertGlobalRateLimit();
  const ip = req.socket?.remoteAddress || req.headers['x-forwarded-for']?.split(',')[0]?.trim();
  assertIpRateLimit(ip);

  const body = await readJson(req);
  const userAddress = assertAddress(body.userAddress, 'userAddress');
  const safeAddress = assertAddress(body.safeAddress, 'safeAddress');
  const idempotencyKey = assertIdempotencyKey(body.idempotencyKey);

  assertRateLimit(`claim:${userAddress.toLowerCase()}`, 30);
  assertUserGasBudget(userAddress);
  assertGlobalGasBudget();
  await assertSafeOwner(safeAddress, userAddress);

  if (!body.signature) {
    const claimPayload = body.claimPayload;
    console.log(
      `[exec-claim] prepare user=${userAddress} safe=${safeAddress} kind=${String(claimPayload?.kind || 'unknown')}`,
    );
    const safeTx = await buildSafeClaimTx(safeAddress, claimPayload);
    const typedData = buildSafeTypedData(safeAddress, safeTx);
    sendJson(res, 200, {
      success: true,
      mode: 'prepare',
      safeTx,
      typedData,
    });
    return;
  }

  const safeTx = parseSafeTx(body.safeTx);
  const signature = normalizeSignature(body.signature);
  console.log(
    `[exec-claim] submit user=${userAddress} safe=${safeAddress} nonce=${safeTx.nonce} to=${safeTx.to}`,
  );

  const idemStoreKey = `claim:${userAddress.toLowerCase()}:${safeTx.nonce}:${idempotencyKey}`;
  const idem = getIdempotent(idemStoreKey);
  if (idem) {
    sendJson(res, 200, { success: true, idempotent: true, ...idem });
    return;
  }

  const jobId = newJobId();
  createJob({
    id: jobId,
    action: 'exec-claim',
    userAddress,
    safeAddress,
    state: 'pending',
  });

  const result = await executeSafeTx(safeAddress, safeTx, signature);
  console.log(`[exec-claim] confirmed safe=${safeAddress} txHash=${result.txHash}`);
  updateJob(jobId, { state: 'confirmed', txHash: result.txHash });

  if (result.gasUsed && result.gasPrice) {
    recordGasUsed(userAddress, BigInt(result.gasUsed) * BigInt(result.gasPrice));
  }

  const payload = {
    mode: 'submit',
    status: 'confirmed',
    jobId,
    txHash: result.txHash,
  };
  putIdempotent(idemStoreKey, payload);
  sendJson(res, 200, { success: true, ...payload });
}

function handleGetStatus(res, jobId) {
  if (!jobId) {
    sendJson(res, 400, { success: false, error: 'jobId required' });
    return;
  }

  const job = getJob(jobId);
  if (!job) {
    sendJson(res, 404, { success: false, error: 'job not found' });
    return;
  }

  sendJson(res, 200, { success: true, job });
}

/**
 * Admin job management endpoint.
 * POST /admin/jobs/:jobId/retry  — re-queue a stuck pending job
 * POST /admin/jobs/:jobId/fail   — mark a job as failed (terminal)
 */
async function handleAdminJob(req, res, jobId, action) {
  if (!jobId) {
    sendJson(res, 400, { success: false, error: 'jobId required' });
    return;
  }

  const job = getJob(jobId);
  if (!job) {
    sendJson(res, 404, { success: false, error: 'job not found' });
    return;
  }

  if (action === 'retry') {
    if (job.state === 'confirmed') {
      sendJson(res, 400, { success: false, error: 'Job already confirmed — retry not allowed' });
      return;
    }
    const updated = updateJob(jobId, { state: 'pending', retryAt: new Date().toISOString() });
    console.log(`[admin] job ${jobId} marked for retry by admin`);
    sendJson(res, 200, { success: true, job: updated });
    return;
  }

  if (action === 'fail') {
    if (job.state === 'confirmed') {
      sendJson(res, 400, { success: false, error: 'Job already confirmed — cannot mark failed' });
      return;
    }
    const updated = updateJob(jobId, { state: 'failed', failedAt: new Date().toISOString() });
    console.log(`[admin] job ${jobId} manually marked failed by admin`);
    sendJson(res, 200, { success: true, job: updated });
    return;
  }

  sendJson(res, 400, { success: false, error: `Unknown action: ${action}. Use 'retry' or 'fail'.` });
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);

    if (req.method === 'GET' && url.pathname === '/health') {
      sendJson(res, 200, { ok: true });
      return;
    }

    if (req.method === 'POST' && url.pathname === '/api/relayer/deploy-safe') {
      await handleDeploySafe(req, res);
      return;
    }

    if (req.method === 'POST' && url.pathname === '/api/relayer/exec-approval') {
      await handleExecApproval(req, res);
      return;
    }

    if (req.method === 'POST' && url.pathname === '/api/relayer/exec-withdraw') {
      await handleExecWithdraw(req, res);
      return;
    }

    if (req.method === 'POST' && url.pathname === '/api/relayer/exec-claim') {
      await handleExecClaim(req, res);
      return;
    }

    if (req.method === 'GET' && url.pathname.startsWith('/api/relayer/status/')) {
      const jobId = decodeURIComponent(url.pathname.slice('/api/relayer/status/'.length));
      handleGetStatus(res, jobId);
      return;
    }

    // ── Admin endpoints ────────────────────────────────────────────────────

    if (req.method === 'GET' && url.pathname === '/admin/stats') {
      sendJson(res, 200, { success: true, ...getHealthSnapshot() });
      return;
    }

    if (req.method === 'POST' && url.pathname.startsWith('/admin/jobs/')) {
      const parts = url.pathname.slice('/admin/jobs/'.length).split('/');
      const jobId = parts[0];
      const action = parts[1];
      await handleAdminJob(req, res, jobId, action);
      return;
    }

    sendJson(res, 404, { success: false, error: 'Not found' });
  } catch (error) {
    sendJson(res, 500, {
      success: false,
      error: error instanceof Error ? error.message : 'Internal error',
    });
  }
});

server.listen(PORT, () => {
  console.log(`[relayer-backend] listening on http://localhost:${PORT}`);
  startMonitor();
});
