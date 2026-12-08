// Geometry for the two-track line diagram.
//
// The first direction's stops form the shared horizontal axis. The return
// direction runs right-to-left on a second track; each of its stops is
// aligned with the geographically nearest axis stop, then smoothed so the
// alignment never runs backwards (isotonic regression), so buses travelling
// in opposite directions on the same street line up vertically.

export const STOP_SPACING = 34
const PAD_X = 56
const LABEL_W = 90
const LABEL_H = 34
const LANE_H = LABEL_H + 8
const LABEL_GAP = 22
const NAME_BAND = 160
const PAD_Y = 14

function distance2(a, b) {
  const dLat = a.lat - b.lat
  const dLon = (a.lon - b.lon) * Math.cos((a.lat * Math.PI) / 180)
  return dLat * dLat + dLon * dLon
}

// Pool-adjacent-violators: best non-decreasing fit to `values`.
function isotonicIncreasing(values) {
  const blocks = []
  for (const v of values) {
    blocks.push({ sum: v, n: 1 })
    while (blocks.length > 1) {
      const b = blocks[blocks.length - 1]
      const a = blocks[blocks.length - 2]
      if (a.sum / a.n <= b.sum / b.n) break
      blocks.splice(blocks.length - 2, 2, { sum: a.sum + b.sum, n: a.n + b.n })
    }
  }
  return blocks.flatMap((b) => Array(b.n).fill(b.sum / b.n))
}

export function alignReturnStops(axisStops, returnStops) {
  const n = axisStops.length
  const m = returnStops.length
  if (m === 0) return []
  const linear = returnStops.map((_, j) => (m > 1 ? (1 - j / (m - 1)) * (n - 1) : 0))
  const haveCoords = axisStops.every((s) => s.lat != null) && returnStops.every((s) => s.lat != null)
  if (!haveCoords || n < 2) return linear

  const nearest = returnStops.map((s) => {
    let best = 0
    let bestD = Infinity
    axisStops.forEach((a, i) => {
      const d = distance2(a, s)
      if (d < bestD) {
        bestD = d
        best = i
      }
    })
    return best
  })
  // The return direction travels right-to-left: fit a non-increasing curve.
  return isotonicIncreasing(nearest.map((x) => -x)).map((x) => -x)
}

function interpolate(xs, position) {
  if (xs.length === 0) return 0
  const i = Math.floor(position)
  if (i >= xs.length - 1) return xs[xs.length - 1]
  if (i < 0) return xs[0]
  const f = position - i
  return xs[i] + (xs[i + 1] - xs[i]) * f
}

function assignLanes(items) {
  const laneEnds = []
  for (const item of [...items].sort((a, b) => a.x - b.x)) {
    const left = item.x - LABEL_W / 2
    let lane = laneEnds.findIndex((end) => end + 6 <= left)
    if (lane === -1) {
      lane = laneEnds.length
      laneEnds.push(0)
    }
    laneEnds[lane] = item.x + LABEL_W / 2
    item.lane = lane
  }
  return laneEnds.length
}

export function layoutDiagram(directions, { spacing = STOP_SPACING } = {}) {
  const [top, bottom] = directions
  const axisStops = top?.stops ?? []
  const toPx = (axisUnits) => PAD_X + axisUnits * spacing

  const topXs = axisStops.map((_, i) => i)
  const bottomXs = bottom ? alignReturnStops(axisStops, bottom.stops) : []

  // Buses waiting at the stand share one label, so termini don't grow tall
  // stacks of "at stand" cards.
  const place = (dir, xs) => {
    const placed = []
    let stand = null
    for (const v of dir?.vehicles ?? []) {
      const item = {
        ...v,
        x: toPx(interpolate(xs, v.position)),
        idealX: v.idealPosition == null ? null : toPx(interpolate(xs, v.idealPosition)),
      }
      if (v.atStand) {
        if (stand) {
          stand.standGroup.push(item)
          continue
        }
        stand = item
        item.standGroup = [item]
      }
      placed.push(item)
    }
    return placed
  }

  const topVehicles = place(top, topXs)
  const bottomVehicles = place(bottom, bottomXs)
  const topLanes = assignLanes(topVehicles)
  const bottomLanes = assignLanes(bottomVehicles)

  const trackA = PAD_Y + Math.max(topLanes, 1) * LANE_H + LABEL_GAP
  const trackB = trackA + NAME_BAND
  const height = trackB + (bottom ? LABEL_GAP + Math.max(bottomLanes, 1) * LANE_H : 0) + PAD_Y

  for (const v of topVehicles) v.labelY = trackA - LABEL_GAP - LABEL_H - v.lane * LANE_H
  for (const v of bottomVehicles) v.labelY = trackB + LABEL_GAP + v.lane * LANE_H

  // The return-direction stop nearest each axis stop (the stop across the
  // road, usually), so a stop popover can show both directions.
  const pairs = axisStops.map((_, i) => {
    let best = -1
    let bestD = Infinity
    bottomXs.forEach((x, j) => {
      const d = Math.abs(x - i)
      if (d < bestD) {
        bestD = d
        best = j
      }
    })
    return best !== -1 && bestD <= 1 ? [bottom.stops[best]] : []
  })

  return {
    width: toPx(Math.max(axisStops.length - 1, 1)) + PAD_X,
    height,
    trackA,
    trackB: bottom ? trackB : null,
    labelW: LABEL_W,
    labelH: LABEL_H,
    axisStops: axisStops.map((s, i) => ({ ...s, x: toPx(i), pairs: pairs[i] })),
    bottomStops: (bottom?.stops ?? []).map((s, j) => ({ ...s, x: toPx(bottomXs[j]) })),
    vehicles: [...topVehicles.map((v) => ({ ...v, track: 'top' })), ...bottomVehicles.map((v) => ({ ...v, track: 'bottom' }))],
  }
}
