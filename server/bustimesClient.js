const BUSTIMES_BASE = 'https://bustimes.org'

// Simple in-memory TTL cache, mirroring tflClient.js — service search results
// barely change, so we don't need to hit bustimes.org on every client request.
const cache = new Map()

function getCached(key, ttlMs) {
  const entry = cache.get(key)
  if (!entry) return null
  if (Date.now() - entry.time > ttlMs) {
    cache.delete(key)
    return null
  }
  return entry.data
}

function setCached(key, data) {
  cache.set(key, { data, time: Date.now() })
}

export class BustimesError extends Error {
  constructor(message, status) {
    super(message)
    this.status = status
  }
}

export async function bustimesFetch(path, { ttlMs = 0 } = {}) {
  if (ttlMs > 0) {
    const cached = getCached(path, ttlMs)
    if (cached) return cached
  }

  const res = await fetch(BUSTIMES_BASE + path)
  if (!res.ok) {
    throw new BustimesError(`bustimes.org request failed (${res.status})`, res.status)
  }

  const data = await res.json()
  if (ttlMs > 0) setCached(path, data)
  return data
}
