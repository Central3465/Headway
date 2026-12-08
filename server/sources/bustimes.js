// bustimes.org: GPS vehicle positions (with progress between stops, delay
// against schedule and fleet details) and the day's timetable, used for the
// scheduled headway at the current time of day.

import { fetchUpstream } from '../lib/http.js'

const BASE = 'https://bustimes.org'

export async function findLondonService(lineId) {
  const url = new URL(`${BASE}/api/services/`)
  url.searchParams.set('search', lineId)
  const data = await fetchUpstream('bustimes.org', url)
  const target = lineId.toUpperCase()
  const matches = (data?.results ?? []).filter(
    (s) => s.region_id === 'L' && String(s.line_name).toUpperCase() === target && (s.mode ?? 'bus') === 'bus',
  )
  const service = matches[0]
  return service ? { id: service.id, slug: service.slug, description: service.description, operators: service.operator ?? [] } : null
}

export function parseVehicleName(name = '', url = '') {
  // bustimes names look like "LT22 - LTZ 1022" (fleet code - registration),
  // or just a registration when the fleet code is unknown.
  const parts = name.split(' - ')
  let fleetCode = null
  let reg = null
  if (parts.length >= 2) {
    fleetCode = parts[0].trim() || null
    reg = parts.slice(1).join('').replace(/\s+/g, '').toUpperCase()
  } else if (name) {
    reg = name.replace(/\s+/g, '').toUpperCase()
  }
  if (!reg && url) {
    const slug = url.split('/').filter(Boolean).pop() ?? ''
    reg = slug.slice(slug.indexOf('-') + 1).replace(/-/g, '').toUpperCase() || null
  }
  return { fleetCode, reg }
}

export function normalizeVehicle(v) {
  const [lon, lat] = v.coordinates ?? []
  const { fleetCode, reg } = parseVehicleName(v.vehicle?.name, v.vehicle?.url)
  return {
    id: v.id,
    reg,
    fleetCode,
    vehicleType: v.vehicle?.features || null,
    lat: typeof lat === 'number' ? lat : null,
    lon: typeof lon === 'number' ? lon : null,
    heading: v.heading ?? null,
    destination: v.destination || null,
    seenAt: v.datetime ? Date.parse(v.datetime) : null,
    delaySeconds: typeof v.delay === 'number' ? v.delay : null,
    prevStop: v.progress?.prev_stop ?? null,
    nextStop: v.progress?.next_stop ?? null,
    progress: typeof v.progress?.progress === 'number' ? v.progress.progress : null,
    url: v.vehicle?.url ? BASE + v.vehicle.url : null,
  }
}

export async function fetchVehicles(serviceId) {
  const url = new URL(`${BASE}/vehicles.json`)
  url.searchParams.set('service', serviceId)
  const data = await fetchUpstream('bustimes.org', url)
  return (Array.isArray(data) ? data : []).map(normalizeVehicle)
}

// Parses the first (origin) row of each timetable table on a bustimes.org
// service page: [{ originAtco, times: ['05:30', '05:45', ...] }]
export function parseTimetableHtml(html) {
  const tables = []
  const tableRe = /<table class="timetable"[\s\S]*?<\/table>/g
  for (const [table] of html.matchAll(tableRe)) {
    const row = /<tr[^>]*>\s*<th class="stop-name"[^>]*>([\s\S]*?)<\/th>([\s\S]*?)<\/tr>/.exec(table)
    if (!row) continue
    const originAtco = /href="\/stops\/([^"]+)"/.exec(row[1])?.[1] ?? null
    const times = [...row[2].matchAll(/<td[^>]*>\s*(?:<[^>]+>\s*)*(\d{1,2}:\d{2})/g)].map((m) => m[1])
    if (times.length) tables.push({ originAtco, times })
  }
  return tables
}

export async function fetchTimetable(slug, date) {
  const url = new URL(`${BASE}/services/${encodeURIComponent(slug)}`)
  url.searchParams.set('date', date)
  const html = await fetchUpstream('bustimes.org', url, { as: 'text', headers: { Accept: 'text/html' } })
  return parseTimetableHtml(html)
}
