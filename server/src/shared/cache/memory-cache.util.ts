export interface BoundedCacheEntry<T> {
  value: T;
  expiresAt: number;
}

/**
 * Bounded, namespace-isolated in-memory TTL cache for strictly public,
 * non-personalized read paths (e.g. destination categories, short-TTL admin aggregates).
 *
 * Security invariants:
 * - Never cache private user state, session credentials, or live room inventory/availability.
 * - Hard-capped entry count avoids unbounded heap growth.
 */
export class BoundedTtlCache {
  private readonly store = new Map<string, BoundedCacheEntry<unknown>>();
  private readonly maxEntries: number;

  constructor(maxEntries = 500) {
    this.maxEntries = Math.max(10, maxEntries);
  }

  public get<T>(key: string, nowMs = Date.now()): T | undefined {
    const entry = this.store.get(key);
    if (!entry) return undefined;
    if (entry.expiresAt <= nowMs) {
      this.store.delete(key);
      return undefined;
    }
    return entry.value as T;
  }

  public set<T>(key: string, value: T, ttlMs: number, nowMs = Date.now()): void {
    if (ttlMs <= 0) return;

    if (this.store.has(key)) {
      this.store.delete(key);
    } else if (this.store.size >= this.maxEntries) {
      const oldestKey = this.store.keys().next().value;
      if (oldestKey !== undefined) {
        this.store.delete(oldestKey);
      }
    }

    this.store.set(key, {
      value,
      expiresAt: nowMs + ttlMs,
    });
  }

  public delete(key: string): void {
    this.store.delete(key);
  }

  public deleteByPrefix(prefix: string): void {
    for (const key of this.store.keys()) {
      if (key.startsWith(prefix)) {
        this.store.delete(key);
      }
    }
  }

  public clear(): void {
    this.store.clear();
  }

  public size(): number {
    return this.store.size;
  }
}

export const sharedPublicCache = new BoundedTtlCache(500);
