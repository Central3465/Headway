// A small TTL cache that also de-duplicates in-flight requests, so twenty
// browsers polling the same route trigger one upstream call, not twenty.
export class TtlCache {
  constructor({ maxEntries = 500 } = {}) {
    this.maxEntries = maxEntries
    this.entries = new Map()
    this.inflight = new Map()
  }

  get(key) {
    const entry = this.entries.get(key)
    // Expired entries are kept (until evicted) so getStale() can use them.
    if (!entry || Date.now() > entry.expires) return undefined
    return entry.value
  }

  // Returns the last value even if it has expired. Used to ride out
  // upstream blips by serving slightly stale data instead of an error.
  getStale(key) {
    return this.entries.get(key)?.value
  }

  set(key, value, ttlMs) {
    if (this.entries.size >= this.maxEntries) {
      // Map preserves insertion order: drop the oldest entry.
      this.entries.delete(this.entries.keys().next().value)
    }
    this.entries.delete(key)
    this.entries.set(key, { value, expires: Date.now() + ttlMs })
  }

  async wrap(key, ttlMs, loader, { staleOnError = false } = {}) {
    const hit = this.get(key)
    if (hit !== undefined) return hit
    if (this.inflight.has(key)) return this.inflight.get(key)

    const promise = (async () => {
      try {
        const value = await loader()
        this.set(key, value, ttlMs)
        return value
      } catch (err) {
        const stale = staleOnError ? this.getStale(key) : undefined
        if (stale !== undefined) return stale
        throw err
      } finally {
        this.inflight.delete(key)
      }
    })()
    this.inflight.set(key, promise)
    return promise
  }
}
