const API_BASE_URL = import.meta.env.DEV
  ? import.meta.env.VITE_API_BASE_URL_LOCAL
  : import.meta.env.VITE_API_BASE_URL

async function getJson(path) {
  const res = await fetch(`${API_BASE_URL}${path}`)
  const data = await res.json().catch(() => null)
  if (!res.ok) {
    throw new Error(data?.error || `Request failed (${res.status})`)
  }
  return data
}

export function fetchLineInfo(lineId) {
  return getJson(`/api/line/${encodeURIComponent(lineId)}/info`)
}

export function fetchLineSequence(lineId, direction = 'all') {
  return getJson(`/api/line/${encodeURIComponent(lineId)}/sequence?direction=${direction}`)
}

export function fetchLineArrivals(lineId) {
  return getJson(`/api/line/${encodeURIComponent(lineId)}/arrivals`)
}

export async function getBustimesRouteId(lineId) {
  const data = await getJson(`/api/bustimes/services?search=${encodeURIComponent(lineId)}`)
  const results = data?.results || []
  return results.filter(
    (r) => r.region_id === 'L' && r.line_name?.toUpperCase() === lineId.toUpperCase(),
  )
}

export function fetchBustimesVehicles(serviceId) {
  return getJson(`/api/bustimes/vehicles?service=${encodeURIComponent(serviceId)}`)
}

export async function fetchRouteBundle(lineId) {
  const [info, sequence, arrivals] = await Promise.all([
    fetchLineInfo(lineId),
    fetchLineSequence(lineId, 'all'),
    fetchLineArrivals(lineId),
  ])
  return { info, sequence, arrivals }
}
