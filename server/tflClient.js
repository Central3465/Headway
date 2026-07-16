const TFL_BASE = 'https://api.tfl.gov.uk'

// Simple in-memory TTL cache — route/sequence data barely changes, so we
// don't need to hit TfL on every request from every connected client.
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

export class TflError extends Error {
  constructor(message, status) {
    super(message)
    this.status = status
  }
}

export async function tflFetch(path, { ttlMs = 0 } = {}) {
  const cacheKey = path
  if (ttlMs > 0) {
    const cached = getCached(cacheKey, ttlMs)
    if (cached) return cached
  }

  const url = new URL(TFL_BASE + path)
  if (process.env.TFL_APP_ID) url.searchParams.set('app_id', process.env.TFL_APP_ID)
  if (process.env.TFL_APP_KEY) url.searchParams.set('app_key', process.env.TFL_APP_KEY)

  const res = await fetch(url)
  if (!res.ok) {
    let message = `TfL API request failed (${res.status})`
    try {
      const body = await res.json()
      if (body?.message) message = body.message
    } catch {
      // ignore non-JSON error bodies
    }
    throw new TflError(message, res.status)
  }

  const data = await res.json()
  if (ttlMs > 0) setCached(cacheKey, data)
  return data
}
