// Tiny in-memory fixed-window rate limiter. No external dependency.
// Good enough for a single-process deployment; swap for Redis if you scale out.
const buckets = new Map();

export function rateLimit(key, { max, windowMs }) {
  const now = Date.now();
  let b = buckets.get(key);
  if (!b || now > b.reset) {
    b = { count: 0, reset: now + windowMs };
    buckets.set(key, b);
  }
  b.count += 1;
  return { ok: b.count <= max, retryAfterMs: Math.max(0, b.reset - now) };
}

// Periodically drop expired buckets so the map can't grow unbounded.
setInterval(() => {
  const now = Date.now();
  for (const [k, b] of buckets) if (now > b.reset) buckets.delete(k);
}, 10 * 60 * 1000).unref?.();
