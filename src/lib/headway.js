export const STATUS = {
  ok: { label: 'On headway', short: 'OK' },
  bunched: { label: 'Bunched', short: 'Bunched' },
  gap: { label: 'Large gap', short: 'Gap' },
  lead: { label: 'Leading bus', short: 'Lead' },
  stand: { label: 'At stand', short: 'Stand' },
  unknown: { label: 'No headway', short: '–' },
}

// The headway a bus should keep: today's timetable if we have it, otherwise
// what buses on this direction are actually achieving right now.
export function targetHeadway(direction) {
  return direction.scheduledHeadwaySeconds ?? direction.observedHeadwaySeconds ?? null
}

export function classify(vehicle, target, settings) {
  if (vehicle.atStand) return 'stand'
  if (vehicle.gapAheadSeconds == null) return 'lead'
  if (!target) return 'unknown'
  const ratio = vehicle.gapAheadSeconds / target
  if (ratio < settings.bunchingPercent / 100) return 'bunched'
  if (ratio > settings.gapPercent / 100) return 'gap'
  return 'ok'
}

// Adds status and the "ideal" position (where the bus would be if it kept
// exactly the target headway behind the bus in front) to each vehicle.
export function analyseDirection(direction, settings) {
  const target = targetHeadway(direction)
  const seg = direction.segmentSeconds || 75
  const vehicles = direction.vehicles.map((v, i) => {
    const status = classify(v, target, settings)
    const ahead = direction.vehicles[i - 1]
    const idealPosition =
      ahead && target && (status === 'bunched' || status === 'gap') ? Math.max(0, ahead.position - target / seg) : null
    return { ...v, status, idealPosition, gpsOnly: !v.sources.includes('countdown') }
  })

  const counts = { ok: 0, bunched: 0, gap: 0, lead: 0, stand: 0, unknown: 0 }
  for (const v of vehicles) counts[v.status]++
  const rated = counts.ok + counts.bunched + counts.gap
  return {
    ...direction,
    target,
    vehicles,
    counts,
    inService: vehicles.length - counts.stand,
    regularity: rated ? Math.round((counts.ok / rated) * 100) : null,
  }
}

export function vehicleLabel(v, settings) {
  if (settings.label === 'fleet' && v.fleetCode) return v.fleetCode
  return v.reg ?? v.fleetCode ?? '?'
}
