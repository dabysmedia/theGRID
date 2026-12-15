/**
 * A small in-memory cache with a hard age limit. FatSecret allows caching its
 * content for at most 24 hours, so every entry remembers when it was fetched
 * and nothing is served past `maxAgeMs` (kept well under 24 hours). Oldest
 * entries are dropped first once `maxEntries` is reached.
 */
export const FATSECRET_MAX_CACHE_MS = 24 * 60 * 60 * 1000

export class TtlCache<V> {
  private readonly entries = new Map<string, { value: V; fetchedAt: number }>()

  constructor(
    private readonly maxAgeMs: number,
    private readonly maxEntries = 500,
    private readonly now: () => number = Date.now,
  ) {
    if (maxAgeMs > FATSECRET_MAX_CACHE_MS) throw new Error("FatSecret content may not be cached for more than 24 hours")
  }

  get(key: string): { value: V; fetchedAt: number } | null {
    const hit = this.entries.get(key)
    if (!hit) return null
    if (this.now() - hit.fetchedAt >= this.maxAgeMs) {
      this.entries.delete(key)
      return null
    }
    return hit
  }

  set(key: string, value: V, fetchedAt = this.now()): void {
    this.entries.delete(key)
    this.entries.set(key, { value, fetchedAt })
    while (this.entries.size > this.maxEntries) {
      const oldest = this.entries.keys().next().value
      if (oldest === undefined) break
      this.entries.delete(oldest)
    }
  }

  /** Drops everything past its age; run on a timer so expired content does not sit in memory. */
  sweep(): void {
    const now = this.now()
    for (const [key, hit] of this.entries) {
      if (now - hit.fetchedAt >= this.maxAgeMs) this.entries.delete(key)
    }
  }

  clear(): void {
    this.entries.clear()
  }

  get size(): number {
    return this.entries.size
  }
}

/** Cache key for search terms: case and spacing do not make a new search. */
export function termsKey(terms: string): string {
  return terms.trim().toLocaleLowerCase().replace(/\s+/g, " ")
}
