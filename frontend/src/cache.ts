// Small in-memory client cache. No TTL sweep — bounded by a fixed, small set
// of key prefixes (dashboard/subjects/subject/topics/topic), so entries never
// requested again just sit there; don't key on anything unbounded (like a
// per-render timestamp) or this stops being true.

interface CacheEntry<T> {
  value: T;
  timestamp: number;
}

const store = new Map<string, CacheEntry<unknown>>();
const inFlight = new Map<string, Promise<unknown>>();

export async function getCached<T>(
  key: string,
  fetcher: () => Promise<T>,
  maxAgeMs = 30_000,
): Promise<T> {
  const cached = store.get(key);
  if (cached && Date.now() - cached.timestamp < maxAgeMs) {
    return cached.value as T;
  }

  const existing = inFlight.get(key);
  if (existing) return existing as Promise<T>;

  // Reserved synchronously, before any await, so a synchronous double-call
  // (e.g. React StrictMode's dev-only double-invoke) sees the slot already
  // taken instead of both calls racing past the miss-check.
  const promise = fetcher()
    .then((value) => {
      store.set(key, { value, timestamp: Date.now() });
      inFlight.delete(key);
      return value;
    })
    .catch((err) => {
      inFlight.delete(key); // don't cache failures, but don't wedge the key either
      throw err;
    });
  inFlight.set(key, promise);
  return promise;
}

/** Deletes every cache entry whose key starts with `keyPrefix`. Pass "" to
 *  clear everything (e.g. on sign-out). */
export function invalidate(keyPrefix: string): void {
  for (const key of store.keys()) {
    if (key.startsWith(keyPrefix)) store.delete(key);
  }
}
