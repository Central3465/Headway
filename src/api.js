// In development Vite proxies /api to the Express server. Set VITE_API_BASE_URL
// when the frontend is hosted separately from the API.
const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/$/, '')

async function getJson(path, { signal } = {}) {
  let res
  try {
    res = await fetch(`${API_BASE_URL}${path}`, { signal })
  } catch (err) {
    if (err.name === 'AbortError') throw err
    throw new Error('Can’t reach the Headway server', { cause: err })
  }
  const data = await res.json().catch(() => null)
  if (!res.ok) {
    const error = new Error(data?.error || `Request failed (${res.status})`)
    error.status = res.status
    throw error
  }
  return data
}

export function fetchRoutes(options) {
  return getJson('/api/routes', options)
}

export function searchPlaces(q, options) {
  return getJson(`/api/search?q=${encodeURIComponent(q)}`, options)
}

export function fetchLive(lineId, options) {
  return getJson(`/api/line/${encodeURIComponent(lineId)}/live`, options)
}

export function fetchStopArrivals(stopCode, options) {
  return getJson(`/api/stop/${encodeURIComponent(stopCode)}/arrivals`, options)
}
