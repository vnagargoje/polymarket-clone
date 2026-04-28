import http from 'node:http';
import { URL } from 'node:url';
import { isAddress } from 'viem';
import { CLOB_HOST, PORT } from './constants.js';
import {
  assertAddress,
  assertApprovalKind,
  assertGasBudget,
  assertGlobalBurstCap,
  assertIdempotencyKey,
  assertIpRateLimit,
  assertKillSwitch,
  assertRateLimit,
  normalizeSignature,
} from './guards.js';
import {
  createJob,
  failJob,
  getDailyGasSpent,
  getIdempotent,
  getJob,
  getUserDailyGasSpent,
  listJobs,
  newJobId,
  putIdempotent,
  recordGasSpend,
  updateJob,
} from './store.js';
import {
  assertSafeOwner,
  buildSafeApprovalTx,
  buildSafeTypedData,
  deploySafeForOwner,
  executeSafeTx,
} from './safe.js';
import { getRelayerMaticBalance } from './relayer.js';

// ─── Utilities ────────────────────────────────────────────────────────────────

/**
 * Structured audit log — emits to stdout as newline-delimited JSON.
 * Every sponsored transaction must be logged here for operational visibility.
 */
function auditLog(event) {
  const entry = {
    ts: new Date().toISOString(),
    ...event,
  };
  process.stdout.write(JSON.stringify(entry) + '\n');
}

/**
 * Extract the best-effort client IP from the request.
 * Respects X-Forwarded-For for deployments behind a proxy/load-balancer.
 */
function getClientIp(req) {
  const xff = req.headers['x-forwarded-for'];
  if (xff) {
    const first = String(xff).split(',')[0].trim();
    return first;
  }
  return req.socket?.remoteAddress ?? '';
}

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

async function getExistingProxy(userAddress) {
  try {
    const response = await fetch(`${CLOB_HOST}/data/proxy?address=${userAddress}`);
    if (!response.ok) return null;
    const data = await response.json();
    const proxy = data?.proxy;
    if (typeof proxy === 'string' && isAddress(proxy)) {
      return proxy;
    }
    return null;
  } catch {
    return null;
  }
}

async function handleDeploySafe(req, res) {
  const body = await readJson(req);
  const userAddressRaw = typeof body.userAddress === 'string' ? body.userAddress : '';
  if (!isAddress(userAddressRaw)) {
    sendJson(res, 400, { success: false, error: 'Invalid userAddress' });
    return;
  }

  const userAddress = userAddressRaw;
  const idempotencyKey = assertIdempotencyKey(body.idempotencyKey);

  assertRateLimit(`deploy:${userAddress.toLowerCase()}`, 6);

  const idemStoreKey = `deploy:${userAddress.toLowerCase()}:${idempotencyKey}`;
  const idem = getIdempotent(idemStoreKey);
  if (idem) {
    sendJson(res, 200, { success: true, idempotent: true, ...idem });
    return;
  }

  const existing = await getExistingProxy(userAddress);
  if (existing) {
    const payload = {
      status: 'existing',
      safeAddress: existing,
      txHash: null,
    };
    putIdempotent(idemStoreKey, payload);
    sendJson(res, 200, { success: true, ...payload });
    return;
  }

  const jobId = newJobId();
  createJob({
    id: jobId,
    action: 'deploy-safe',
    userAddress,
    state: 'pending',
  });

  const result = await deploySafeForOwner(userAddress);
  updateJob(jobId, {
    state: 'confirmed',
    safeAddress: result.safeAddress,
    txHash: result.txHash,
  });

  const payload = {
    status: 'deployed',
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
  const body = await readJson(req);
  const userAddress = assertAddress(body.userAddress, 'userAddress');
  const safeAddress = assertAddress(body.safeAddress, 'safeAddress');
  const kind = assertApprovalKind(body.kind);
  const idempotencyKey = assertIdempotencyKey(body.idempotencyKey);

  assertRateLimit(`approval:${userAddress.toLowerCase()}`, 20);
  await assertSafeOwner(safeAddress, userAddress);

  if (!body.signature) {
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
  updateJob(jobId, {
    state: 'confirmed',
    txHash: result.txHash,
  });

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

    if (req.method === 'GET' && url.pathname.startsWith('/api/relayer/status/')) {
      const jobId = decodeURIComponent(url.pathname.slice('/api/relayer/status/'.length));
      handleGetStatus(res, jobId);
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
});
