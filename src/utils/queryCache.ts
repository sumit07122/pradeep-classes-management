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

export function invalidateQueryCache(prefix?: string | string[]): void {
  if (!prefix) {
    memoryCache.clear();
    return;
  }
  const prefixes = Array.isArray(prefix) ? prefix : [prefix];
  for (const key of Array.from(memoryCache.keys())) {
    if (prefixes.some((p) => key.startsWith(p))) {
      memoryCache.delete(key);
    }
  }
}

export function invalidateFinanceCache(): void {
  invalidateQueryCache(["finance:", "dashboard:", "fees:"]);
}

if (typeof window !== "undefined") {
  window.addEventListener("pc:refresh", () => {
    memoryCache.clear();
  });
}
