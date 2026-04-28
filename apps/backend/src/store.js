const JOB_TTL_MS = 1000 * 60 * 60 * 24;
const IDEMPOTENCY_TTL_MS = 1000 * 60 * 60 * 24;
const GAS_SPEND_TTL_MS = 1000 * 60 * 60 * 25; // slightly longer than 24h to cover window edges

const jobs = new Map();
const idempotency = new Map();
// gasSpend: key = `day:YYYY-MM-DD` or `user:address:YYYY-MM-DD`, value = bigint wei
const gasSpend = new Map();

function now() {
  return Date.now();
}

function gc() {
  const t = now();
  for (const [id, job] of jobs.entries()) {
    if (t - job.updatedAt > JOB_TTL_MS) jobs.delete(id);
  }
  for (const [key, rec] of idempotency.entries()) {
    if (t - rec.createdAt > IDEMPOTENCY_TTL_MS) idempotency.delete(key);
  }
  for (const [key, rec] of gasSpend.entries()) {
    if (t - rec.recordedAt > GAS_SPEND_TTL_MS) gasSpend.delete(key);
  }
}

export function newJobId() {
  gc();
  return crypto.randomUUID();
}

export function createJob(input) {
  gc();
  const t = now();
  const job = {
    ...input,
    createdAt: t,
    updatedAt: t,
  };
  jobs.set(job.id, job);
  return job;
}

export function updateJob(id, patch) {
  gc();
  const existing = jobs.get(id);
  if (!existing) return null;
  const updated = {
    ...existing,
    ...patch,
    updatedAt: now(),
  };
  jobs.set(id, updated);
  return updated;
}

export function getJob(id) {
  gc();
  return jobs.get(id) || null;
}

export function getIdempotent(key) {
  gc();
  const rec = idempotency.get(key);
  return rec ? rec.payload : null;
}

export function putIdempotent(key, payload) {
  gc();
  idempotency.set(key, {
    createdAt: now(),
    payload,
  });
}
