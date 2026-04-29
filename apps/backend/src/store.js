const JOB_TTL_MS = 1000 * 60 * 60 * 24;
const IDEMPOTENCY_TTL_MS = 1000 * 60 * 60 * 24;

const jobs = new Map();
const idempotency = new Map();

// ─── Tx counters for success-ratio monitoring ─────────────────────────────────
const counters = {
  totalSubmitted: 0,
  totalConfirmed: 0,
  totalFailed: 0,
};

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
}

export function newJobId() {
  gc();
  return crypto.randomUUID();
}

export function createJob(input) {
  gc();
  counters.totalSubmitted += 1;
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

  // Track confirmed/failed transitions
  if (patch.state === 'confirmed' && existing.state !== 'confirmed') {
    counters.totalConfirmed += 1;
  } else if (patch.state === 'failed' && existing.state !== 'failed') {
    counters.totalFailed += 1;
  }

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

/** Returns current in-memory stats for monitoring. Does not run GC. */
export function getCounters() {
  return { ...counters, activeJobs: jobs.size };
}
