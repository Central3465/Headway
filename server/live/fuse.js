// Fuses iBus static stop sequences, TfL Countdown predictions and bustimes.org
// GPS positions into one picture of every bus on a route.
//
// Positions are expressed in "stop units" along each run's stop sequence:
// 0 = first stop, 3.4 = 40% of the way from stop 3 to stop 4.
//
// Headways are measured, not guessed: Countdown predicts each bus's arrival at
// every stop still ahead of it, so the gap between two consecutive buses is
// the difference between their predicted arrival times at the first stop
// both of them are still heading for.

const DEFAULT_SEGMENT_SECONDS = 75
const PAST_TOLERANCE_MS = 30 * 1000
const GPS_FRESH_MS = 3 * 60 * 1000
const GPS_POSITION_FRESH_MS = 90 * 1000

export function median(values) {
  const v = values.filter((x) => Number.isFinite(x)).sort((a, b) => a - b)
  if (v.length === 0) return null
  const mid = Math.floor(v.length / 2)
  return v.length % 2 ? v[mid] : (v[mid - 1] + v[mid]) / 2
}

const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x))

function buildStopIndex(stops) {
  const byAtco = new Map()
  const byCode = new Map()
  stops.forEach((s, i) => {
    if (s.atco) byAtco.set(s.atco, [...(byAtco.get(s.atco) ?? []), i])
    if (s.code) byCode.set(s.code, [...(byCode.get(s.code) ?? []), i])
  })
  return { byAtco, byCode }
}

function indicesFor(index, { atco, code }) {
  return (atco && index.byAtco.get(atco)) || (code && index.byCode.get(code)) || null
}

// Loop routes call at the same stop twice; Countdown's visit number says which.
function resolveIndex(index, prediction) {
  const list = indicesFor(index, prediction)
  if (!list) return undefined
  return list[clamp((prediction.visit || 1) - 1, 0, list.length - 1)]
}

function nearestIndex(list, target) {
  return list.reduce((best, i) => (Math.abs(i - target) < Math.abs(best - target) ? i : best), list[0])
}

function namesMatch(a, b) {
  if (!a || !b) return false
  const x = a.toLowerCase()
  const y = b.toLowerCase()
  return x.includes(y) || y.includes(x)
}

function countdownVehicles(runs, indexes, predictions, now) {
  const byVehicle = new Map()
  for (const p of predictions) {
    if (!(p.direction === 1 || p.direction === 2)) continue
    if (!Number.isFinite(p.time) || p.time < now - PAST_TOLERANCE_MS) continue
    const idx = resolveIndex(indexes[p.direction], p)
    if (idx === undefined) continue
    if (!byVehicle.has(p.vehicleId)) byVehicle.set(p.vehicleId, { 1: [], 2: [] })
    byVehicle.get(p.vehicleId)[p.direction].push({ ...p, idx })
  }

  const vehicles = []
  for (const [vehicleId, byRun] of byVehicle) {
    // A bus near the end of a trip can already have predictions for its next
    // trip in the other direction; the current trip is the one with the
    // soonest prediction.
    const candidates = [1, 2]
      .filter((r) => byRun[r].length > 0)
      .map((r) => ({ run: r, soonest: Math.min(...byRun[r].map((p) => p.time)) }))
      .sort((a, b) => a.soonest - b.soonest)
    if (candidates.length === 0) continue
    const run = candidates[0].run

    const times = new Map()
    for (const p of byRun[run]) {
      if (!times.has(p.idx) || p.time < times.get(p.idx)) times.set(p.idx, p.time)
    }
    const nextIndex = Math.min(...times.keys())
    const sample = byRun[run][0]
    vehicles.push({
      key: `cd:${vehicleId}`,
      vehicleId,
      reg: sample.reg,
      tripId: sample.tripId,
      destination: sample.destination,
      run,
      nextIndex,
      times,
      etaSeconds: Math.max(0, Math.round((times.get(nextIndex) - now) / 1000)),
      sources: ['countdown'],
    })
  }

  // Typical time between consecutive stops on each run, from the predictions.
  const segmentSeconds = { 1: DEFAULT_SEGMENT_SECONDS, 2: DEFAULT_SEGMENT_SECONDS }
  for (const run of [1, 2]) {
    const deltas = []
    for (const v of vehicles) {
      if (v.run !== run) continue
      for (const [i, t] of v.times) {
        const next = v.times.get(i + 1)
        if (next != null) deltas.push((next - t) / 1000)
      }
    }
    const m = median(deltas.filter((d) => d >= 10 && d <= 900))
    if (m) segmentSeconds[run] = m
  }

  for (const v of vehicles) {
    const tNext = v.times.get(v.nextIndex)
    const tAfter = v.times.get(v.nextIndex + 1)
    let seg = tAfter != null ? (tAfter - tNext) / 1000 : null
    if (!(seg >= 10 && seg <= 900)) seg = segmentSeconds[v.run]
    if (v.nextIndex === 0) {
      v.position = 0
      v.atStand = v.etaSeconds > 60
    } else {
      v.position = v.nextIndex - 1 + clamp(1 - v.etaSeconds / seg, 0, 0.97)
      v.atStand = false
    }
    v.nextStop = runs[v.run][v.nextIndex]
  }

  return { vehicles, segmentSeconds }
}

function placeGps(runs, indexes, gps, preferredRun, nearIndex) {
  const tryRun = (run) => {
    const nextList = gps.nextStop ? indexes[run].byAtco.get(gps.nextStop) : null
    if (!nextList) return null
    const prevList = gps.prevStop ? indexes[run].byAtco.get(gps.prevStop) : null
    let next = nearIndex != null ? nearestIndex(nextList, nearIndex) : nextList[0]
    if (prevList && nearIndex == null) {
      // Prefer the occurrence that directly follows the previous stop.
      const paired = nextList.find((n) => prevList.some((p) => n - p >= 1 && n - p <= 2))
      if (paired != null) next = paired
    }
    const progress = gps.progress == null ? 0.5 : clamp(gps.progress, 0, 1)
    const position = next === 0 ? 0 : next - 1 + progress
    return { run, nextIndex: next, position, linked: Boolean(prevList) }
  }

  if (preferredRun) return tryRun(preferredRun)
  const options = [tryRun(1), tryRun(2)].filter(Boolean)
  if (options.length === 2) {
    const byLink = options.filter((o) => o.linked)
    if (byLink.length === 1) return byLink[0]
    const byDest = options.filter((o) => namesMatch(runs[o.run].at(-1)?.name, gps.destination))
    if (byDest.length === 1) return byDest[0]
  }
  return options[0] ?? null
}

export function fuseLine({ sequence, predictions = [], gpsVehicles = [], now = Date.now() }) {
  const runs = { 1: sequence.runs[1] ?? [], 2: sequence.runs[2] ?? [] }
  const indexes = { 1: buildStopIndex(runs[1]), 2: buildStopIndex(runs[2]) }

  const { vehicles, segmentSeconds } = countdownVehicles(runs, indexes, predictions, now)
  const byReg = new Map(vehicles.filter((v) => v.reg).map((v) => [v.reg, v]))

  // Merge bustimes.org GPS data: enrich Countdown buses, and add buses that
  // Countdown isn't predicting (e.g. just left the stand, or iBus dropouts).
  for (const g of gpsVehicles) {
    if (!g.seenAt || now - g.seenAt > GPS_FRESH_MS) continue
    const match = g.reg ? byReg.get(g.reg) : null
    if (match) {
      Object.assign(match, {
        fleetCode: g.fleetCode,
        vehicleType: g.vehicleType,
        delaySeconds: g.delaySeconds,
        lat: g.lat,
        lon: g.lon,
        seenAt: g.seenAt,
        url: g.url,
      })
      match.sources.push('bustimes')
      if (now - g.seenAt <= GPS_POSITION_FRESH_MS && !match.atStand) {
        const placed = placeGps(runs, indexes, g, match.run, match.nextIndex)
        if (placed && Math.abs(placed.position - match.position) <= 3) match.position = placed.position
      }
      continue
    }
    const placed = placeGps(runs, indexes, g)
    if (!placed) continue
    vehicles.push({
      key: `bt:${g.id}`,
      vehicleId: null,
      reg: g.reg,
      fleetCode: g.fleetCode,
      vehicleType: g.vehicleType,
      destination: g.destination,
      run: placed.run,
      nextIndex: placed.nextIndex,
      nextStop: runs[placed.run][placed.nextIndex],
      position: placed.position,
      etaSeconds: null,
      times: new Map(),
      delaySeconds: g.delaySeconds,
      lat: g.lat,
      lon: g.lon,
      seenAt: g.seenAt,
      url: g.url,
      atStand: false,
      sources: ['bustimes'],
    })
  }

  const directions = [1, 2]
    .filter((run) => runs[run].length > 0)
    .map((run) => {
      // Front of the route first. Buses waiting at the stand share position 0,
      // so the one departing soonest counts as ahead.
      const list = vehicles
        .filter((v) => v.run === run)
        .sort((a, b) => b.position - a.position || (a.etaSeconds ?? Infinity) - (b.etaSeconds ?? Infinity))
      const gaps = []
      list.forEach((v, i) => {
        const ahead = list[i - 1]
        v.gapAheadSeconds = null
        v.gapMethod = null
        v.gapBehindSeconds = null
        if (!ahead) return
        let gap = null
        let method = 'estimated'
        const from = Math.max(ahead.nextIndex, v.nextIndex)
        for (let k = from; k < runs[run].length; k++) {
          const ta = ahead.times.get(k)
          const tb = v.times.get(k)
          if (ta != null && tb != null) {
            gap = (tb - ta) / 1000
            method = 'predicted'
            break
          }
        }
        if (gap == null) gap = (ahead.position - v.position) * segmentSeconds[run]
        v.gapAheadSeconds = Math.max(0, Math.round(gap))
        v.gapMethod = method
        ahead.gapBehindSeconds = v.gapAheadSeconds
        if (!ahead.atStand && !v.atStand) gaps.push(v.gapAheadSeconds)
      })

      return {
        run,
        origin: runs[run][0]?.name ?? '',
        destination: runs[run].at(-1)?.name ?? '',
        segmentSeconds: Math.round(segmentSeconds[run]),
        observedHeadwaySeconds: gaps.length ? Math.round(median(gaps)) : null,
        stops: runs[run].map((s) => ({
          code: s.code,
          atco: s.atco,
          name: s.name,
          interchanges: s.interchanges,
          lat: s.lat,
          lon: s.lon,
        })),
        vehicles: list.map((v) => ({
          key: v.key,
          reg: v.reg ?? null,
          fleetCode: v.fleetCode ?? null,
          vehicleType: v.vehicleType ?? null,
          destination: v.destination ?? null,
          tripId: v.tripId ?? null,
          position: Math.round(v.position * 1000) / 1000,
          nextIndex: v.nextIndex,
          nextStopName: v.nextStop?.name ?? null,
          etaSeconds: v.etaSeconds,
          atStand: v.atStand,
          gapAheadSeconds: v.gapAheadSeconds,
          gapBehindSeconds: v.gapBehindSeconds,
          gapMethod: v.gapMethod,
          delaySeconds: v.delaySeconds ?? null,
          lat: v.lat ?? null,
          lon: v.lon ?? null,
          seenAt: v.seenAt ?? null,
          url: v.url ?? null,
          sources: v.sources,
        })),
      }
    })

  return { directions }
}

// Scheduled headway around the current time, from origin departure times.
export function headwayFromTimes(times, nowMinutes) {
  const mins = []
  let dayOffset = 0
  let prev = -1
  for (const t of times) {
    const [h, m] = t.split(':').map(Number)
    let v = h * 60 + m + dayOffset
    if (v < prev) {
      dayOffset += 24 * 60
      v += 24 * 60
    }
    mins.push(v)
    prev = v
  }
  for (const window of [45, 90, 150]) {
    // Consider both today's times and wrap-around past midnight.
    const near = mins.filter((v) => Math.abs(v - nowMinutes) <= window || Math.abs(v - 1440 - nowMinutes) <= window)
    if (near.length >= 3) {
      const gaps = []
      for (let i = 1; i < near.length; i++) {
        const g = near[i] - near[i - 1]
        if (g > 0 && g <= 120) gaps.push(g)
      }
      const m = median(gaps)
      if (m) return Math.round(m * 60)
    }
  }
  return null
}
