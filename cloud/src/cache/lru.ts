export interface CacheEntry<T> {
  value: T;
  expiresAt: number;
  bytes: number;
}

export interface LruStats {
  entries: number;
  maxEntries: number;
  approxBytes: number;
  hits: number;
  misses: number;
  evictions: number;
  inFlight: number;
}

function estimateBytes(value: unknown): number {
  if (typeof value === "string") return value.length * 2;
  try {
    return JSON.stringify(value).length * 2;
  } catch {
    return 128;
  }
}

/**
 * Bounded O(1) Map-backed LRU cache with TTL and single-flight request deduplication.
 * Keeps memory predictable inside 256 MiB Cloud Run free-tier instances while slashing Firestore/RSS reads.
 */
export class LruCache<T> {
  private readonly store = new Map<string, CacheEntry<T>>();
  private readonly inflight = new Map<string, Promise<T>>();
  private approxBytes = 0;
  private hits = 0;
  private misses = 0;
  private evictions = 0;

  constructor(
    private readonly maxEntries = 2000,
    private readonly defaultTtlMs = 5 * 60 * 1000
  ) {}

  get(key: string, now = Date.now()): T | undefined {
    const entry = this.store.get(key);
    if (!entry) {
      this.misses += 1;
      return undefined;
    }
    if (entry.expiresAt <= now) {
      this.store.delete(key);
      this.approxBytes = Math.max(0, this.approxBytes - entry.bytes);
      this.evictions += 1;
      this.misses += 1;
      return undefined;
    }
    // Refresh recency in O(1) using Map insertion order.
    this.store.delete(key);
    this.store.set(key, entry);
    this.hits += 1;
    return entry.value;
  }

  set(key: string, value: T, ttlMs = this.defaultTtlMs, now = Date.now()): void {
    const existing = this.store.get(key);
    if (existing) {
      this.approxBytes = Math.max(0, this.approxBytes - existing.bytes);
      this.store.delete(key);
    }
    const bytes = estimateBytes(value);
    this.store.set(key, {
      value,
      expiresAt: now + Math.max(100, ttlMs),
      bytes
    });
    this.approxBytes += bytes;

    while (this.store.size > this.maxEntries) {
      const oldestKey = this.store.keys().next().value;
      if (oldestKey === undefined) break;
      const oldest = this.store.get(oldestKey);
      this.store.delete(oldestKey);
      if (oldest) this.approxBytes = Math.max(0, this.approxBytes - oldest.bytes);
      this.evictions += 1;
    }
  }

  delete(key: string): boolean {
    const existing = this.store.get(key);
    if (!existing) return false;
    this.approxBytes = Math.max(0, this.approxBytes - existing.bytes);
    return this.store.delete(key);
  }

  clear(): void {
    this.store.clear();
    this.approxBytes = 0;
  }

  /**
   * Deduplicate concurrent fetches for the same key (cache stampede guard).
   */
  async singleFlight(key: string, factory: () => Promise<T>, ttlMs = this.defaultTtlMs): Promise<{ value: T; cached: boolean }> {
    const hit = this.get(key);
    if (hit !== undefined) {
      return { value: hit, cached: true };
    }
    const pending = this.inflight.get(key);
    if (pending) {
      const value = await pending;
      return { value, cached: true };
    }
    const promise = factory()
      .then((value) => {
        this.set(key, value, ttlMs);
        return value;
      })
      .finally(() => {
        this.inflight.delete(key);
      });
    this.inflight.set(key, promise);
    const value = await promise;
    return { value, cached: false };
  }

  stats(): LruStats {
    return {
      entries: this.store.size,
      maxEntries: this.maxEntries,
      approxBytes: this.approxBytes,
      hits: this.hits,
      misses: this.misses,
      evictions: this.evictions,
      inFlight: this.inflight.size
    };
  }
}
