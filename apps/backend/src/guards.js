import { isAddress } from 'viem';

const WINDOW_MS = 60_000;
const LIMIT_PER_WINDOW = 20;

// Tighter limits for IP-based buckets (guards against single-IP spray)
const IP_LIMIT_PER_WINDOW = 10;

// Global burst cap — max requests across all users within each window
const GLOBAL_LIMIT_PER_WINDOW = 200;

const buckets = new Map();

function now() {
  return Date.now();
}

// ─── Kill switch ─────────────────────────────────────────────────────────────

export function checkKillSwitch() {
  const val = (process.env.RELAYER_KILL_SWITCH || '').toLowerCase();
  if (val === '1' || val === 'true' || val === 'yes') {
    throw new Error('Relayer is temporarily disabled. Please try again later.');
  }
}

// ─── Rate limiting ────────────────────────────────────────────────────────────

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

/** Per-IP rate limit — stricter than per-EOA to catch unauthenticated probing. */
export function assertIpRateLimit(ip) {
  if (!ip) return; // no IP available (internal call), skip
  assertRateLimit(`ip:${ip}`, IP_LIMIT_PER_WINDOW);
}

/** Global burst cap — shared across all users. Prevents sudden avalanches. */
export function assertGlobalRateLimit() {
  assertRateLimit('__global__', GLOBAL_LIMIT_PER_WINDOW);
}

// ─── Daily gas budget ────────────────────────────────────────────────────────

const DAILY_BUDGET_KEY = '__daily_budget__';
const USER_DAILY_BUDGET_PREFIX = 'user_daily_budget:';

/**
 * Called after a sponsored tx is submitted. Tracks gas spent (in wei as bigint).
 * Stored in a shared Map keyed by UTC day string to auto-reset daily.
 */
const gasBudgets = new Map();

function getTodayKey() {
  return new Date().toISOString().slice(0, 10); // "2026-04-28"
}

function getBudget(key) {
  const today = getTodayKey();
  const entry = gasBudgets.get(key);
  if (!entry || entry.day !== today) return { day: today, spent: 0n };
  return entry;
}

/**
 * Assert per-user daily gas budget. `RELAYER_USER_DAILY_GAS_BUDGET_MATIC` controls
 * the cap (default 0.05 MATIC = 50_000_000_000_000_000 wei).
 */
export function assertUserGasBudget(userAddress) {
  const capMatic = parseFloat(process.env.RELAYER_USER_DAILY_GAS_BUDGET_MATIC || '0.05');
  const capWei = BigInt(Math.floor(capMatic * 1e18));
  const key = USER_DAILY_BUDGET_PREFIX + userAddress.toLowerCase();
  const entry = getBudget(key);
  if (entry.spent >= capWei) {
    throw new Error('Daily gas budget for this wallet has been reached. Please try again tomorrow.');
  }
}

/**
 * Assert global daily gas budget. `RELAYER_DAILY_GAS_BUDGET_MATIC` controls the cap
 * (default 5 MATIC = 5_000_000_000_000_000_000 wei).
 */
export function assertGlobalGasBudget() {
  const capMatic = parseFloat(process.env.RELAYER_DAILY_GAS_BUDGET_MATIC || '5');
  const capWei = BigInt(Math.floor(capMatic * 1e18));
  const entry = getBudget(DAILY_BUDGET_KEY);
  if (entry.spent >= capWei) {
    throw new Error('Global daily gas budget has been reached. Please try again tomorrow.');
  }
}

/**
 * Record gas used after a successful sponsored tx.
 * `gasUsedWei` should be a bigint (gasUsed * gasPrice).
 */
export function recordGasUsed(userAddress, gasUsedWei) {
  const today = getTodayKey();
  const gas = typeof gasUsedWei === 'bigint' ? gasUsedWei : BigInt(gasUsedWei || 0);

  // Global
  const global = getBudget(DAILY_BUDGET_KEY);
  gasBudgets.set(DAILY_BUDGET_KEY, { day: today, spent: global.spent + gas });

  // Per-user
  const userKey = USER_DAILY_BUDGET_PREFIX + userAddress.toLowerCase();
  const user = getBudget(userKey);
  gasBudgets.set(userKey, { day: today, spent: user.spent + gas });
}

/** Returns current day's global and per-user gas spend for monitoring. */
export function getGasStats(userAddress) {
  const global = getBudget(DAILY_BUDGET_KEY);
  const userKey = USER_DAILY_BUDGET_PREFIX + userAddress.toLowerCase();
  const user = getBudget(userKey);
  return {
    globalSpentWei: global.spent.toString(),
    userSpentWei: user.spent.toString(),
    day: getTodayKey(),
  };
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
