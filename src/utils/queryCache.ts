interface CacheEntry<T> {
  data: T;
  timestamp: number;
  ttlMs: number;
}

const memoryCache = new Map<string, CacheEntry<any>>();
const inflightRequests = new Map<string, Promise<any>>();
const DEFAULT_TTL_MS = 60_000; // 60 seconds fresh window
const MAX_CACHE_ENTRIES = 160;

export function getQueryCache<T>(key: string): { data: T; isFresh: boolean } | null {
  const entry = memoryCache.get(key);
  if (!entry) return null;
  const age = Date.now() - entry.timestamp;
  // Refresh LRU order on hit
  memoryCache.delete(key);
  memoryCache.set(key, entry);
  return {
    data: entry.data as T,
    isFresh: age <= entry.ttlMs,
  };
}

export function setQueryCache<T>(key: string, data: T, ttlMs: number = DEFAULT_TTL_MS): void {
  if (memoryCache.has(key)) {
    memoryCache.delete(key);
  } else if (memoryCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = memoryCache.keys().next().value;
    if (oldestKey !== undefined) {
      memoryCache.delete(oldestKey);
    }
  }
  memoryCache.set(key, {
    data,
    timestamp: Date.now(),
    ttlMs,
  });
}

/**
 * Deduplicates concurrent in-flight promises for the same cache key and returns
 * cached data if fresh (unless forceRefresh is true).
 */
export async function withQueryCache<T>(
  key: string,
  fetcher: () => Promise<T>,
  options?: { ttlMs?: number; forceRefresh?: boolean; shouldCache?: (result: T) => boolean }
): Promise<T> {
  const ttlMs = options?.ttlMs ?? DEFAULT_TTL_MS;
  const forceRefresh = options?.forceRefresh ?? false;

  if (!forceRefresh) {
    const cached = getQueryCache<T>(key);
    if (cached && cached.isFresh) {
      return cached.data;
    }
  }

  const existingInflight = inflightRequests.get(key);
  if (existingInflight && !forceRefresh) {
    return existingInflight as Promise<T>;
  }

  const promise = (async () => {
    try {
      const result = await fetcher();
      const canCache = options?.shouldCache ? options.shouldCache(result) : true;
      if (canCache) {
        setQueryCache(key, result, ttlMs);
      }
      return result;
    } finally {
      inflightRequests.delete(key);
    }
  })();

  inflightRequests.set(key, promise);
  return promise;
}

export function invalidateQueryCache(prefix?: string | string[]): void {
  if (!prefix) {
    memoryCache.clear();
    inflightRequests.clear();
    return;
  }
  const prefixes = Array.isArray(prefix) ? prefix : [prefix];
  for (const key of Array.from(memoryCache.keys())) {
    if (prefixes.some((p) => key.startsWith(p))) {
      memoryCache.delete(key);
    }
  }
  for (const key of Array.from(inflightRequests.keys())) {
    if (prefixes.some((p) => key.startsWith(p))) {
      inflightRequests.delete(key);
    }
  }
}

export function invalidateFinanceCache(): void {
  invalidateQueryCache(["finance:", "dashboard:", "fees:"]);
}

export function invalidateStudentsCache(): void {
  invalidateQueryCache(["students:", "dashboard:", "batches:", "search:students:"]);
}

export function getQueryCacheStats(): { size: number; inflight: number } {
  return {
    size: memoryCache.size,
    inflight: inflightRequests.size,
  };
}

if (typeof window !== "undefined") {
  window.addEventListener("pc:refresh", () => {
    memoryCache.clear();
    inflightRequests.clear();
  });
}
