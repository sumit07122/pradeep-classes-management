interface CacheEntry<T> {
  data: T;
  timestamp: number;
  ttlMs: number;
}

const memoryCache = new Map<string, CacheEntry<any>>();
const DEFAULT_TTL_MS = 60_000; // 60 seconds fresh window

export function getQueryCache<T>(key: string): { data: T; isFresh: boolean } | null {
  const entry = memoryCache.get(key);
  if (!entry) return null;
  const age = Date.now() - entry.timestamp;
  return {
    data: entry.data as T,
    isFresh: age <= entry.ttlMs,
  };
}

export function setQueryCache<T>(key: string, data: T, ttlMs: number = DEFAULT_TTL_MS): void {
  memoryCache.set(key, {
    data,
    timestamp: Date.now(),
    ttlMs,
  });
}

export function invalidateQueryCache(prefix?: string): void {
  if (!prefix) {
    memoryCache.clear();
    return;
  }
  for (const key of memoryCache.keys()) {
    if (key.startsWith(prefix)) {
      memoryCache.delete(key);
    }
  }
}

if (typeof window !== "undefined") {
  window.addEventListener("pc:refresh", () => {
    memoryCache.clear();
  });
}
