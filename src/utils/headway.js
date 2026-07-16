const DEFAULT_AVG_STOP_SECONDS = 75

export const HEADWAY_STATUS = {
  BUNCHING: 'bunching',
  GAP: 'gap',
  NORMAL: 'normal',
  UNKNOWN: 'unknown',
}

// Naptan stop-point ids encode a bay letter suffix (e.g. "490012692E" vs
// "490012692W") that can differ between the sequence endpoint and a given
// arrival prediction for the same physical stop. Stripping the trailing
// letters gives a stable key to fall back on when the exact id doesn't match.
function stopKey(id) {
  return id.replace(/[A-Za-z]+$/, '')
}

// Picks the longest stopPointSequence branch for a direction — routes with
// short branches/turnbacks report multiple sequences per direction, and the
// longest one is the representative full route.
export function getDirectionStops(sequence, direction) {
  const candidates = (sequence?.stopPointSequences || []).filter((s) => s.direction === direction)
  if (candidates.length === 0) return []
  const longest = candidates.reduce((a, b) => (b.stopPoint.length > a.stopPoint.length ? b : a))
  return longest.stopPoint.map((sp) => ({ id: sp.id, name: sp.name, lat: sp.lat, lon: sp.lon }))
}

export function getStopsByDirection(sequence) {
  return {
    inbound: getDirectionStops(sequence, 'inbound'),
    outbound: getDirectionStops(sequence, 'outbound'),
  }
}

function buildStopIndex(stops) {
  const exact = new Map()
  const byPrefix = new Map()
  stops.forEach((s, i) => {
    exact.set(s.id, i)
    const key = stopKey(s.id)
    if (!byPrefix.has(key)) byPrefix.set(key, i)
  })
  return { exact, byPrefix }
}

function findStopIndex(index, naptanId) {
  if (index.exact.has(naptanId)) return index.exact.get(naptanId)
  const key = stopKey(naptanId)
  return index.byPrefix.has(key) ? index.byPrefix.get(key) : undefined
}

// Keeps only the closest upcoming prediction per vehicle+direction — TfL
// reports one row per stop still ahead of a bus, and we only need "where is
// it right now".
export function pickNextStopPerVehicle(arrivals) {
  const byVehicle = new Map()
  for (const a of arrivals) {
    const key = `${a.vehicleId}|${a.direction}`
    const existing = byVehicle.get(key)
    if (!existing || a.timeToStation < existing.timeToStation) {
      byVehicle.set(key, a)
    }
  }
  return [...byVehicle.values()]
}

export function computeVehicleStates(stopsByDirection, arrivals, { avgStopSeconds = DEFAULT_AVG_STOP_SECONDS } = {}) {
  const indexByDirection = {
    inbound: buildStopIndex(stopsByDirection.inbound || []),
    outbound: buildStopIndex(stopsByDirection.outbound || []),
  }

  return pickNextStopPerVehicle(arrivals)
    .map((a) => {
      const stops = stopsByDirection[a.direction] || []
      const index = indexByDirection[a.direction]
      const idx = index ? findStopIndex(index, a.naptanId) : undefined
      if (idx === undefined || stops.length === 0) return null

      const stopFraction = Math.min(Math.max(a.timeToStation, 0) / avgStopSeconds, 0.92)
      const progress = Math.max(0, idx - stopFraction)
      // Normalize each vehicle's ETA back to a "virtual" time at stop 0, so
      // vehicles approaching different stops become comparable.
      const expected = new Date(a.expectedArrival).getTime()
      const virtualStartTime = expected - idx * avgStopSeconds * 1000

      return {
        vehicleId: a.vehicleId,
        tripId: a.tripId,
        direction: a.direction,
        destinationName: a.destinationName || a.towards || 'Unknown',
        towards: a.towards,
        nextStopName: stops[idx]?.name,
        nextStopId: a.naptanId,
        timeToStation: a.timeToStation,
        expectedArrival: a.expectedArrival,
        stopIndex: idx,
        totalStops: stops.length,
        progress,
        progressFraction: stops.length > 1 ? progress / (stops.length - 1) : 0,
        virtualStartTime,
      }
    })
    .filter(Boolean)
}

const AHEAD_ARROW = '▲'
const BEHIND_ARROW = '▼'

// Formats a headway gap (seconds) as a signed minute count for the bus-card
// label, e.g. "▲2m". Returns a placeholder when the gap can't be computed
// (no neighbouring vehicle, or a bustimes.org vehicle not in the headway calc).
export function formatGapMinutes(seconds, arrow) {
  if (seconds == null || Number.isNaN(seconds)) return `${arrow}--`
  const minutes = Math.round(seconds / 60)
  return `${arrow}${minutes}m`
}

export function formatAheadGap(seconds) {
  return formatGapMinutes(seconds, AHEAD_ARROW)
}

export function formatBehindGap(seconds) {
  return formatGapMinutes(seconds, BEHIND_ARROW)
}

// Finds the stop geographically closest to a vehicle position. Distances are
// compared in raw lat/lon degrees rather than converted to metres — over the
// span of a single route that's fine for picking a nearest neighbour, since
// we only need relative ordering, not an absolute distance.
function nearestStopIndex(stops, lat, lon) {
  let bestIndex = -1
  let bestDist = Infinity
  stops.forEach((s, i) => {
    if (typeof s.lat !== 'number' || typeof s.lon !== 'number') return
    const dLat = s.lat - lat
    const dLon = s.lon - lon
    const dist = dLat * dLat + dLon * dLon
    if (dist < bestDist) {
      bestDist = dist
      bestIndex = i
    }
  })
  return bestIndex === -1 ? null : { index: bestIndex, distance: bestDist }
}

function endpointMatchesDestination(stops, destination) {
  const endpoint = stops[stops.length - 1]
  if (!endpoint?.name || !destination) return false
  const a = endpoint.name.toLowerCase()
  const b = destination.toLowerCase()
  return a.includes(b) || b.includes(a)
}

// bustimes.org vehicles only carry a lat/lon and a destination string, not a
// stop index like the TfL arrivals feed does. This snaps each vehicle onto
// the same stop-sequence progress line the TfL vehicles use, so both sources
// can be drawn on one track: pick the direction whose final stop name best
// matches the vehicle's destination (falling back to whichever direction has
// the geographically closer stop), then use that nearest stop's index as the
// vehicle's position.
export function computeBustimesVehicleStates(stopsByDirection, bustimesVehicles = []) {
  const directions = ['outbound', 'inbound']
  return bustimesVehicles
    .map((v) => {
      const [lon, lat] = v.coordinates || []
      if (typeof lat !== 'number' || typeof lon !== 'number') return null

      let direction = directions.find((dir) => endpointMatchesDestination(stopsByDirection[dir] || [], v.destination))
      let nearest = direction ? nearestStopIndex(stopsByDirection[direction] || [], lat, lon) : null

      if (!direction || !nearest) {
        direction = null
        nearest = null
        for (const dir of directions) {
          const candidate = nearestStopIndex(stopsByDirection[dir] || [], lat, lon)
          if (candidate && (!nearest || candidate.distance < nearest.distance)) {
            nearest = candidate
            direction = dir
          }
        }
      }
      if (!direction || !nearest) return null

      const stops = stopsByDirection[direction]
      const idx = nearest.index
      return {
        vehicleId: v.vehicle?.name || `bt-${v.id}`,
        tripId: v.trip_id,
        direction,
        destinationName: v.destination || 'Unknown',
        towards: v.destination,
        nextStopName: stops[idx]?.name,
        nextStopId: stops[idx]?.id,
        timeToStation: null,
        expectedArrival: v.datetime,
        stopIndex: idx,
        totalStops: stops.length,
        progress: idx,
        progressFraction: stops.length > 1 ? idx / (stops.length - 1) : 0,
        virtualStartTime: null,
        headwayStatus: HEADWAY_STATUS.UNKNOWN,
        headwaySeconds: null,
        gapBehindSeconds: null,
        scheduledProgressFraction: null,
        source: 'bustimes',
        lastSeen: v.datetime,
      }
    })
    .filter(Boolean)
}

// Flags bunching (following the bus ahead too closely) or a large gap,
// relative to a target headway, by comparing each vehicle's normalized
// "virtual" time to the vehicle ahead of it on the same direction.
export function withHeadwayStatus(vehicles, targetHeadwaySeconds, avgStopSeconds = DEFAULT_AVG_STOP_SECONDS) {
  const byDirection = new Map()
  for (const v of vehicles) {
    if (!byDirection.has(v.direction)) byDirection.set(v.direction, [])
    byDirection.get(v.direction).push(v)
  }

  const result = []
  for (const group of byDirection.values()) {
    const sorted = [...group].sort((a, b) => b.progress - a.progress)
    // First pass: compare each vehicle to the one ahead of it (gap-to-ahead,
    // and the "ideal" position it would occupy if it kept exactly
    // targetHeadwaySeconds behind that vehicle).
    const withAheadGap = sorted.map((v, i) => {
      const ahead = sorted[i - 1]
      if (!ahead) {
        return { ...v, headwayStatus: HEADWAY_STATUS.UNKNOWN, headwaySeconds: null, scheduledProgressFraction: null }
      }
      const gapSeconds = (v.virtualStartTime - ahead.virtualStartTime) / 1000
      let status = HEADWAY_STATUS.NORMAL
      if (gapSeconds < targetHeadwaySeconds * 0.45) status = HEADWAY_STATUS.BUNCHING
      else if (gapSeconds > targetHeadwaySeconds * 1.6) status = HEADWAY_STATUS.GAP
      // progress advances at ~1 stop per avgStopSeconds, so a headway that's
      // off by (gapSeconds - targetHeadwaySeconds) translates to that many
      // stops of positional offset from where the vehicle actually is.
      const scheduledProgress = v.progress + (gapSeconds - targetHeadwaySeconds) / avgStopSeconds
      const scheduledProgressFraction = v.totalStops > 1 ? scheduledProgress / (v.totalStops - 1) : 0
      return { ...v, headwayStatus: status, headwaySeconds: gapSeconds, scheduledProgressFraction }
    })
    // Second pass: the gap-to-ahead computed for the *next* vehicle in the
    // sorted order is exactly this vehicle's gap-to-behind.
    withAheadGap.forEach((v, i) => {
      const behind = withAheadGap[i + 1]
      result.push({ ...v, gapBehindSeconds: behind ? behind.headwaySeconds : null })
    })
  }
  return result
}

export function formatCountdown(seconds) {
  if (seconds == null || Number.isNaN(seconds)) return '--:--'
  const s = Math.max(0, Math.round(seconds))
  const m = Math.floor(s / 60)
  const r = s % 60
  return `${m}:${String(r).padStart(2, '0')}`
}

export function abbreviateStopName(name) {
  if (!name) return ''
  return name
    .split(/[\s/]+/)
    .filter(Boolean)
    .slice(0, 4)
    .map((word) => word.slice(0, 2))
}
