import { isAddress } from 'viem';

const WINDOW_MS = 60_000;
const LIMIT_PER_WINDOW = 20;
const buckets = new Map();

// ─── IP rate limiting ─────────────────────────────────────────────────────────
// Separate buckets for IPs — stricter limit to prevent unauthenticated abuse.
const ipBuckets = new Map();
const IP_LIMIT_PER_WINDOW = 10;

// ─── Global burst cap ─────────────────────────────────────────────────────────
let globalBucket = { count: 0, resetAt: 0 };
const GLOBAL_BURST_LIMIT = parseInt(process.env.RELAYER_GLOBAL_BURST || '100', 10);

function now() {
  return Date.now();
}

export function assertAddress(input, name = 'address') {
  if (!isAddress(input)) throw new Error(`Invalid ${name}`);
  return input;
}

export function assertIdempotencyKey(input) {
  const key = typeof input === 'string' ? input.trim() : '';
  if (key.length < 8 || key.length > 128) {
    throw new Error('Invalid idempotency key');
  }
  return key;
}

export function assertRateLimit(key, limit = LIMIT_PER_WINDOW) {
  const t = now();
  const bucket = buckets.get(key);
  if (!bucket || t >= bucket.resetAt) {
    buckets.set(key, { count: 1, resetAt: t + WINDOW_MS });
    return;
  }

  if (bucket.count >= limit) {
    throw new Error('Rate limit exceeded, please retry shortly');
  }

  bucket.count += 1;
  buckets.set(key, bucket);
}

export function assertIpRateLimit(ip) {
  if (!ip) return; // If IP cannot be determined, skip rather than block
  const t = now();
  const bucket = ipBuckets.get(ip);
  if (!bucket || t >= bucket.resetAt) {
    ipBuckets.set(ip, { count: 1, resetAt: t + WINDOW_MS });
    return;
  }
  if (bucket.count >= IP_LIMIT_PER_WINDOW) {
    throw new Error('IP rate limit exceeded, please retry shortly');
  }
  bucket.count += 1;
  ipBuckets.set(ip, bucket);
}

export function assertGlobalBurstCap() {
  const t = now();
  if (t >= globalBucket.resetAt) {
    globalBucket = { count: 1, resetAt: t + WINDOW_MS };
    return;
  }
  if (globalBucket.count >= GLOBAL_BURST_LIMIT) {
    throw new Error('Service temporarily at capacity, please retry shortly');
  }
  globalBucket.count += 1;
}

export function assertKillSwitch() {
  const killed = process.env.RELAYER_KILL_SWITCH;
  if (killed === 'true' || killed === '1') {
    throw new Error('Gasless relayer is temporarily disabled');
  }
}

/**
 * Assert the relayer has not exceeded its daily MATIC gas budget.
 * @param {bigint} dailySpentWei - Total wei already spent today across all users.
 * @param {bigint} userSpentWei  - Wei spent today by this specific user EOA.
 */
export function assertGasBudget(dailySpentWei, userSpentWei) {
  const dailyBudgetMatic = parseFloat(process.env.RELAYER_DAILY_GAS_BUDGET_MATIC || '5');
  const perUserBudgetMatic = parseFloat(process.env.RELAYER_PER_USER_GAS_BUDGET_MATIC || '0.05');
  const WEI_PER_MATIC = 10n ** 18n;

  const dailyBudgetWei = BigInt(Math.floor(dailyBudgetMatic * 1e18));
  const perUserBudgetWei = BigInt(Math.floor(perUserBudgetMatic * 1e18));

  if (dailySpentWei >= dailyBudgetWei) {
    throw new Error('Daily relayer gas budget exhausted, try again tomorrow');
  }
  if (userSpentWei >= perUserBudgetWei) {
    throw new Error('Per-user gas budget exceeded for today');
  }
}

export function normalizeSignature(signature) {
  if (!/^0x[0-9a-fA-F]{130}$/.test(signature)) {
    throw new Error('Invalid Safe signature length');
  }

  const hex = signature.slice(2);
  const vHex = hex.slice(128, 130);
  const v = parseInt(vHex, 16);
  const normalizedV = v < 27 ? v + 27 : v;

  if (normalizedV !== 27 && normalizedV !== 28) {
    throw new Error('Invalid signature v value');
  }

  return `0x${hex.slice(0, 128)}${normalizedV.toString(16).padStart(2, '0')}`;
}

export function assertApprovalKind(input) {
  const kind = typeof input === 'string' ? input : '';
  const allowed = new Set([
    'usdc-ctf',
    'usdc-neg-risk-ctf',
    'ctf-ctf',
    'ctf-neg-risk-ctf',
  ]);
  if (!allowed.has(kind)) throw new Error('Unsupported approval kind');
  return kind;
}
