import { readFileSync } from 'node:fs'
import { TtlCache } from '../lib/cache.js'
import { londonNow } from '../lib/londonTime.js'
import { getRouteSequence } from '../sources/ibus.js'
import { fetchLinePredictions, fetchStopPredictions } from '../sources/countdown.js'
import { findLondonService, fetchVehicles, fetchTimetable } from '../sources/bustimes.js'
import { fetchLineStatus } from '../sources/tfl.js'
import { fuseLine, headwayFromTimes } from './fuse.js'

const cache = new TtlCache({ maxEntries: 2000 })

const SECOND = 1000
const MINUTE = 60 * SECOND
const HOUR = 60 * MINUTE

// Whole-day average headways scraped from bustimes.org timetables; only used
// when today's timetable can't be fetched.
let staticFrequency = {}
try {
  staticFrequency = JSON.parse(readFileSync(new URL('../../route_frequency.json', import.meta.url), 'utf8'))
} catch {
  staticFrequency = {}
}

async function settle(promise) {
  try {
    return { ok: true, value: await promise }
  } catch (err) {
    return { ok: false, error: err.message }
  }
}

function getService(lineId) {
  return cache.wrap(`bt-service:${lineId}`, 24 * HOUR, () => findLondonService(lineId), { staleOnError: true })
}

async function getGps(lineId) {
  const service = await getService(lineId)
  if (!service) return { service: null, vehicles: [] }
  const vehicles = await cache.wrap(`bt-vehicles:${service.id}`, 10 * SECOND, () => fetchVehicles(service.id))
  return { service, vehicles }
}

async function getScheduledHeadway(lineId, sequence) {
  const { date, minutes } = londonNow()
  const service = await getService(lineId)
  let tables = []
  if (service) {
    tables = await cache.wrap(`bt-timetable:${service.slug}:${date}`, 3 * HOUR, () => fetchTimetable(service.slug, date), {
      staleOnError: true,
    })
  }

  const result = { 1: null, 2: null, source: null }
  if (tables.length) {
    const used = new Set()
    for (const run of [1, 2]) {
      const firstStops = new Set(sequence.runs[run].slice(0, 3).map((s) => s.atco))
      let table = tables.findIndex((t, i) => !used.has(i) && firstStops.has(t.originAtco))
      if (table === -1) table = tables.findIndex((_, i) => !used.has(i))
      if (table === -1) continue
      used.add(table)
      result[run] = headwayFromTimes(tables[table].times, minutes)
    }
    if (result[1] || result[2]) {
      result.source = 'timetable'
      result[1] ??= result[2]
      result[2] ??= result[1]
      return result
    }
  }

  const fallback = staticFrequency[lineId]
  if (fallback) return { 1: fallback * 60, 2: fallback * 60, source: 'average' }
  return result
}

async function buildLive(lineId) {
  const sequence = await getRouteSequence(lineId)
  if (!sequence) return null

  const [countdown, gps, status, scheduled] = await Promise.all([
    settle(fetchLinePredictions(lineId)),
    settle(getGps(lineId)),
    settle(cache.wrap(`tfl-status:${lineId}`, 2 * MINUTE, () => fetchLineStatus(lineId), { staleOnError: true })),
    settle(getScheduledHeadway(lineId, sequence)),
  ])

  if (!countdown.ok && !gps.ok) {
    const err = new Error(`No live data available: ${countdown.error}`)
    err.status = 502
    throw err
  }

  const now = countdown.ok && countdown.value.serverTime ? countdown.value.serverTime : Date.now()
  const { directions } = fuseLine({
    sequence,
    predictions: countdown.ok ? countdown.value.predictions : [],
    gpsVehicles: gps.ok ? gps.value.vehicles : [],
    now,
  })

  const sched = scheduled.ok ? scheduled.value : { 1: null, 2: null, source: null }
  for (const d of directions) d.scheduledHeadwaySeconds = sched[d.run] ?? null

  const seen = new Set()
  const disruptions = (status.ok ? status.value : []).filter((d) => {
    const key = d.description || d.severity
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })

  return {
    line: lineId,
    generatedAt: now,
    scheduledHeadwaySource: sched.source,
    operators: gps.ok ? (gps.value.service?.operators ?? []) : [],
    bustimesUrl: gps.ok && gps.value.service ? `https://bustimes.org/services/${gps.value.service.slug}` : null,
    disruptions,
    directions,
    sources: {
      ibus: 'ok',
      countdown: countdown.ok ? 'ok' : countdown.error,
      bustimes: gps.ok ? (gps.value.service ? 'ok' : 'no matching service') : gps.error,
      tflStatus: status.ok ? 'ok' : status.error,
    },
  }
}

export function getLive(lineId) {
  return cache.wrap(`live:${lineId}`, 10 * SECOND, () => buildLive(lineId))
}

export function getStopArrivals(stopCode) {
  return cache.wrap(`stop:${stopCode}`, 15 * SECOND, () => fetchStopPredictions(stopCode))
}
