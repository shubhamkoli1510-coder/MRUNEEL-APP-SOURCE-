export type RateLimitWindowStore = Map<string, number[]>;

export interface RateLimitDecision {
  allowed: boolean;
  recentCount: number;
}

/**
 * Bounded in-process sliding-window limiter.
 * Expired keys are pruned when the store reaches capacity; if it remains full,
 * new keys fail closed instead of allowing unbounded memory growth.
 */
export function consumeRateLimitWindow(
  store: RateLimitWindowStore,
  key: string,
  now: number,
  windowMs: number,
  limit: number,
  maxKeys = 10_000,
): RateLimitDecision {
  if (!key || !Number.isFinite(now) || !Number.isFinite(windowMs) ||
      windowMs <= 0 || !Number.isInteger(limit) || limit < 1 ||
      !Number.isInteger(maxKeys) || maxKeys < 1) {
    return { allowed: false, recentCount: 0 };
  }

  const cutoff = now - windowMs;
  const recent = (store.get(key) ?? []).filter(timestamp =>
    Number.isFinite(timestamp) && timestamp > cutoff && timestamp <= now,
  );
  if (recent.length >= limit) {
    store.set(key, recent);
    return { allowed: false, recentCount: recent.length };
  }

  if (!store.has(key) && store.size >= maxKeys) {
    for (const [storedKey, timestamps] of store) {
      const active = timestamps.filter(timestamp =>
        Number.isFinite(timestamp) && timestamp > cutoff && timestamp <= now,
      );
      if (active.length) store.set(storedKey, active);
      else store.delete(storedKey);
    }
    if (store.size >= maxKeys) {
      return { allowed: false, recentCount: 0 };
    }
  }

  recent.push(now);
  store.set(key, recent);
  return { allowed: true, recentCount: recent.length };
}
