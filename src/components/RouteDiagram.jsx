import { useEffect, useMemo, useRef, useState } from 'react'
import {
  getStopsByDirection,
  computeVehicleStates,
  computeBustimesVehicleStates,
  withHeadwayStatus,
  formatAheadGap,
  formatBehindGap,
  abbreviateStopName,
} from '../utils/headway'
import routeFrequency from '../../route_frequency.json'
import './RouteDiagram.css'

const STOP_SPACING = 44
const LINE_Y = 230
const DIAGRAM_HEIGHT = 460
const CARD_W = 122
const CARD_GAP = 34
const CARD_H = 92
const LANE_STEP = CARD_H + 14
const LANE_COLLISION_PX = CARD_W * 0.9

const STATUS_LABEL = {
  bunching: 'Bunching',
  gap: 'Large gap',
  normal: 'On headway',
  unknown: 'Tracking',
}

// The scheduled/predicted marker and its connector are only drawn when a
// vehicle is off headway (bunching or a gap) — on-headway vehicles just show
// their actual position, per the single dotted line.
function isOffHeadway(v) {
  return v.scheduledX != null && (v.headwayStatus === 'bunching' || v.headwayStatus === 'gap')
}

function layoutCards(vehicles) {
  const sides = { top: [], bottom: [] }

  // Group vehicles by direction
  const byDirection = {}
  vehicles.forEach(v => {
    if (!byDirection[v.direction]) byDirection[v.direction] = []
    byDirection[v.direction].push(v)
  })

  // Assign directions to sides (consistent alphabetical ordering)
  const directions = Object.keys(byDirection).sort()
  const directionToSide = {
    [directions[0]]: 'top',
    [directions[1]]: 'bottom'
  }

  // Sort vehicles within each direction by x and assign to sides
  directions.forEach(direction => {
    byDirection[direction]
      .sort((a, b) => a.x - b.x)
      .forEach(v => {
        const side = directionToSide[direction]
        const lane = sides[side]

        let laneIndex = 0
        for (let l = 0; l < lane.length; l++) {
          const last = lane[l]
          if (last && Math.abs(last.x - v.x) < LANE_COLLISION_PX) {
            laneIndex = Math.max(laneIndex, last.laneIndex + 1)
          }
        }
        lane.push({ x: v.x, laneIndex })
        v.side = side
        v.laneIndex = laneIndex
      })
  })

  return vehicles
}

export default function RouteDiagram({ lineId, status, error, data, options, onRetry, onRemove, onToggleFavorite, isFavorited }) {
  const diagramRef = useRef(null)
  const [fitToScreen, setFitToScreen] = useState(false)
  const [containerWidth, setContainerWidth] = useState(0)
  const [selectedStopId, setSelectedStopId] = useState(null)
  const [arrivalsData, setArrivalsData] = useState(null)
  const [arrivalsLoading, setArrivalsLoading] = useState(false)
  const [arrivalsError, setArrivalsError] = useState(null)

  useEffect(() => {
    const el = diagramRef.current
    if (!el) return
    const observer = new ResizeObserver((entries) => {
      setContainerWidth(entries[0].contentRect.width)
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  const handleStopClick = async (stopId, stopName) => {
    if (selectedStopId === stopId) {
      setSelectedStopId(null)
      return
    }
    setSelectedStopId(stopId)
    setArrivalsLoading(true)
    setArrivalsError(null)
    try {
      const response = await fetch(`/api/stop/${encodeURIComponent(stopId)}/arrivals`)
      if (!response.ok) {
        throw new Error('Failed to fetch arrivals')
      }
      const arrivals = await response.json()
      setArrivalsData({ stopName, arrivals })
    } catch (err) {
      setArrivalsError(err.message)
      setArrivalsData(null)
    } finally {
      setArrivalsLoading(false)
    }
  }

  const computed = useMemo(() => {
    if (!data) return null
    const { sequence, arrivals, bustimesVehicles } = data
    const stopsByDirection = getStopsByDirection(sequence)
    const spineDirection = stopsByDirection.outbound.length >= stopsByDirection.inbound.length ? 'outbound' : 'inbound'
    const spineStops = stopsByDirection[spineDirection]
    if (spineStops.length === 0) return { stopsByDirection, spineDirection, spineStops, vehicles: [] }

    const rawVehicles = computeVehicleStates(stopsByDirection, arrivals.filter((a) => a.lineId === lineId.toLowerCase()), {
      avgStopSeconds: options.avgStopSeconds,
    })
    const routeHeadwayMin = routeFrequency[lineId] || 10
    const withStatus = withHeadwayStatus(rawVehicles, routeHeadwayMin * 60, options.avgStopSeconds).map((v) => ({
      ...v,
      source: 'tfl',
    }))
    const bustimesStatus = computeBustimesVehicleStates(stopsByDirection, bustimesVehicles)

    const trackWidth = Math.max((spineStops.length - 1) * STOP_SPACING, 240)
    const vehicles = [...withStatus, ...bustimesStatus].map((v) => {
      const fraction = v.direction === spineDirection ? v.progressFraction : 1 - v.progressFraction
      const scheduledFraction =
        v.scheduledProgressFraction == null
          ? null
          : v.direction === spineDirection
            ? v.scheduledProgressFraction
            : 1 - v.scheduledProgressFraction
      const scheduledX = scheduledFraction == null ? null : Math.min(Math.max(scheduledFraction * trackWidth, 0), trackWidth)
      return { ...v, x: fraction * trackWidth, scheduledX }
    })

    // For duplicate TfL vehicles at the same stop, keep only the one with shortest timeToStation (most recent/live)
    const tflByIdDirStop = {}
    vehicles.forEach((v) => {
      if (v.source === 'tfl') {
        const key = `${v.vehicleId}-${v.direction}-${v.naptanId}`
        if (!tflByIdDirStop[key] || (v.timeToStation ?? Infinity) < (tflByIdDirStop[key].timeToStation ?? Infinity)) {
          tflByIdDirStop[key] = v
        }
      }
    })

    // Rebuild vehicles array with deduplicated TfL data, then filter out bustimes if matching TfL exists
    const dedupTflVehicles = Object.values(tflByIdDirStop)
    let filteredVehicles = dedupTflVehicles.filter((v) => v.source !== 'bustimes')

    // Add bustimes vehicles only if no matching TfL vehicle exists
    vehicles.forEach((v) => {
      if (v.source === 'bustimes') {
        const hasTflMatch = dedupTflVehicles.some((tfl) => tfl.vehicleId === v.tflCode && tfl.direction === v.direction)
        if (!hasTflMatch) {
          filteredVehicles.push(v)
        }
      }
    })

    // For each vehicle ID, if one direction has no status info, prefer the opposite direction
    const vehiclesByIdAndDir = {}
    filteredVehicles.forEach((v) => {
      const key = v.vehicleId
      if (!vehiclesByIdAndDir[key]) vehiclesByIdAndDir[key] = {}
      if (!vehiclesByIdAndDir[key][v.direction]) vehiclesByIdAndDir[key][v.direction] = []
      vehiclesByIdAndDir[key][v.direction].push(v)
    })

    const excludeIndices = new Set()
    Object.entries(vehiclesByIdAndDir).forEach(([, byDirection]) => {
      const directions = Object.keys(byDirection)
      if (directions.length === 2) {
        const dir1Vehicles = byDirection[directions[0]]
        const dir2Vehicles = byDirection[directions[1]]

        dir1Vehicles.forEach((v1) => {
          const hasStatus1 = v1.headwaySeconds != null || v1.gapBehindSeconds != null
          const matchingDir2 = dir2Vehicles.find((v2) => {
            const hasStatus2 = v2.headwaySeconds != null || v2.gapBehindSeconds != null
            return hasStatus2
          })

          if (hasStatus1 && matchingDir2) {
            excludeIndices.add(filteredVehicles.indexOf(v1))
          }
        })
      }
    })

    filteredVehicles = filteredVehicles.filter((_, i) => !excludeIndices.has(i))

    // If a vehicle has no lead vehicle (no headwaySeconds), default its status to 'normal' (on headway)
    filteredVehicles = filteredVehicles.map((v) => {
      if (v.headwaySeconds == null && v.source === 'tfl') {
        return { ...v, headwayStatus: 'normal' }
      }
      return v
    })

    layoutCards(filteredVehicles)

    // Calculate required diagram height based on lanes
    const bottomLanes = Math.max(...filteredVehicles.filter(v => v.side === 'bottom').map(v => v.laneIndex ?? -1), -1)
    const spaceBelow = bottomLanes >= 0 ? CARD_GAP + (bottomLanes + 1) * LANE_STEP + CARD_H : 0
    const minDiagramHeight = LINE_Y + spaceBelow
    const diagramHeight = Math.max(DIAGRAM_HEIGHT, minDiagramHeight)

    return { stopsByDirection, spineDirection, spineStops, vehicles: filteredVehicles, trackWidth, diagramHeight }
  }, [data, lineId, options.avgStopSeconds])

  const hasDisruption = data?.info?.disruptions?.length > 0
  const fullWidth = computed ? computed.trackWidth + CARD_W : 0
  const fullHeight = computed ? computed.diagramHeight : 0
  const fitScale = containerWidth && fullWidth ? Math.min(1, containerWidth / fullWidth) : 1

  return (
    <section className="route-card">
      <header className="route-card__head">
        <span className={`route-card__dot${hasDisruption ? ' is-disrupted' : ''}`} />
        <h2>Route {lineId}</h2>
        {hasDisruption && <span className="route-card__badge">⚠ Real-time disruption</span>}
        {status === 'loading' && <span className="route-card__badge route-card__badge--muted">Loading…</span>}
        {status === 'error' && <span className="route-card__badge route-card__badge--error">{error}</span>}
        <div className="route-card__spacer" />
        {data?.info && (
          <span className="route-card__endpoints">{formatEndpoints(data.info)}</span>
        )}
        {computed && (
          <span className="route-card__count">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="currentColor"
                d="M4 16c0 .88.39 1.67 1 2.22V19a1 1 0 0 0 1 1h1a1 1 0 0 0 1-1v-1h8v1a1 1 0 0 0 1 1h1a1 1 0 0 0 1-1v-.78c.61-.55 1-1.34 1-2.22V6c0-3.5-3.58-4-8-4s-8 .5-8 4zm3.5 1a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3m9 0a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3M18 11H6V6h12z"
              />
            </svg>
            {computed.vehicles.length}
          </span>
        )}
        {computed && computed.spineStops.length > 0 && (
          <button
            type="button"
            className={`route-card__fit${fitToScreen ? ' is-active' : ''}`}
            aria-label={fitToScreen ? 'Show actual size' : 'Fit diagram to screen'}
            aria-pressed={fitToScreen}
            title={fitToScreen ? 'Show actual size' : 'Fit to screen'}
            onClick={() => setFitToScreen((v) => !v)}
          >
            ⛶
          </button>
        )}
        {onToggleFavorite && (
          <button
            type="button"
            className={`route-card__favorite${isFavorited ? ' is-active' : ''}`}
            aria-label={isFavorited ? `Remove route ${lineId} from favorites` : `Add route ${lineId} to favorites`}
            title={isFavorited ? 'Remove from favorites' : 'Add to favorites'}
            onClick={() => onToggleFavorite(lineId)}
          >
            {isFavorited ? '★' : '☆'}
          </button>
        )}
        <button type="button" className="route-card__remove" aria-label={`Remove route ${lineId}`} onClick={onRemove}>
          ×
        </button>
      </header>

      {status === 'error' && (
        <div className="route-card__error">
          <p>{error}</p>
          <button type="button" className="btn btn--primary" onClick={onRetry}>
            Retry
          </button>
        </div>
      )}

      {status === 'loading' && !data && <div className="route-card__loading">Fetching live data for route {lineId}…</div>}

      {computed && computed.spineStops.length === 0 && status !== 'loading' && (
        <div className="route-card__error">
          <p>No stop sequence found for route {lineId}. Check the route number and try again.</p>
        </div>
      )}

      {computed && computed.spineStops.length > 0 && (
        <div
          className="route-diagram"
          ref={diagramRef}
          style={{
            height: fitToScreen ? fullHeight * fitScale : fullHeight,
            overflowX: fitToScreen ? 'hidden' : 'auto',
            overflowY: fitToScreen ? 'hidden' : 'hidden',
          }}
        >
          <div
            className="route-diagram__track"
            style={{
              width: computed.trackWidth + CARD_W,
              height: fullHeight,
              transform: fitToScreen ? `scale(${fitScale})` : undefined,
              transformOrigin: 'top left',
            }}
          >
            <svg
              className="route-diagram__connectors"
              width={computed.trackWidth + CARD_W}
              height={computed.diagramHeight}
            >
              <line
                x1={CARD_W / 2}
                y1={LINE_Y}
                x2={computed.trackWidth + CARD_W / 2}
                y2={LINE_Y}
                className="route-diagram__spine"
              />
              {computed.spineStops.map((s, i) => (
                <g key={s.id}>
                  <circle cx={i * STOP_SPACING + CARD_W / 2} cy={LINE_Y} r={4} className="route-diagram__stop-dot" />
                  <circle
                    cx={i * STOP_SPACING + CARD_W / 2}
                    cy={LINE_Y - 20}
                    r={6}
                    className={`route-diagram__stop-click-dot${selectedStopId === s.id ? ' is-active' : ''}`}
                    onClick={() => handleStopClick(s.id, s.name)}
                    style={{ cursor: 'pointer' }}
                  />
                </g>
              ))}
            </svg>

            {computed.spineStops.map((s, i) => (
              <div
                key={s.id}
                className="route-diagram__stop"
                style={{ left: i * STOP_SPACING + CARD_W / 2 - 15, top: LINE_Y - 34 }}
                title={s.name}
              >
                {abbreviateStopName(s.name).map((part, idx) => (
                  <span key={idx}>{part}</span>
                ))}
              </div>
            ))}

            <svg
              className="route-diagram__vehicle-layer"
              width={computed.trackWidth + CARD_W}
              height={computed.diagramHeight}
            >
              {computed.vehicles.map((v) => {
                const cx = v.x + CARD_W / 2
                const cardY = v.side === 'top' ? LINE_Y - CARD_GAP - v.laneIndex * LANE_STEP : LINE_Y + CARD_GAP + v.laneIndex * LANE_STEP
                return (
                  <line
                    key={v.source + v.vehicleId + v.direction}
                    x1={cx}
                    y1={LINE_Y}
                    x2={cx}
                    y2={cardY}
                    className={`route-diagram__connector route-diagram__connector--${v.headwayStatus}`}
                  />
                )
              })}
              {computed.vehicles.map((v) => {
                if (!isOffHeadway(v)) return null
                const cx = v.x + CARD_W / 2
                const scx = v.scheduledX + CARD_W / 2
                const cardY = v.side === 'top' ? LINE_Y - CARD_GAP - v.laneIndex * LANE_STEP : LINE_Y + CARD_GAP + v.laneIndex * LANE_STEP
                return (
                  <line
                    key={`sched-${v.source}${v.vehicleId}${v.direction}`}
                    x1={scx}
                    y1={LINE_Y}
                    x2={cx}
                    y2={cardY}
                    className={`route-diagram__connector route-diagram__connector--scheduled route-diagram__connector--${v.headwayStatus}`}
                  />
                )
              })}
              {computed.vehicles.map((v) => (
                <circle
                  key={`dot-${v.source}-${v.vehicleId}-${v.direction}`}
                  cx={v.x + CARD_W / 2}
                  cy={LINE_Y}
                  r={5}
                  className={`route-diagram__bus-dot route-diagram__bus-dot--${v.headwayStatus}`}
                />
              ))}
              {computed.vehicles.map((v) => {
                if (!isOffHeadway(v)) return null
                return (
                  <circle
                    key={`sched-dot-${v.source}-${v.vehicleId}-${v.direction}`}
                    cx={v.scheduledX + CARD_W / 2}
                    cy={LINE_Y}
                    r={5}
                    className={`route-diagram__bus-dot route-diagram__bus-dot--scheduled route-diagram__bus-dot--${v.headwayStatus}`}
                  >
                    <title>Scheduled position</title>
                  </circle>
                )
              })}
            </svg>
            
            {computed.vehicles.map((v) => {
              const cardTop =
                v.side === 'top'
                  ? LINE_Y - CARD_GAP - v.laneIndex * LANE_STEP - CARD_H
                  : LINE_Y + CARD_GAP + v.laneIndex * LANE_STEP
              const isBustimes = v.source === 'bustimes'
              return (
                <div
                  key={v.source + v.vehicleId + v.direction}
                  className={`bus-card bus-card--${v.headwayStatus} bus-card--${v.side}${isBustimes ? ' bus-card--bustimes' : ''}`}
                  style={{ left: v.x, top: cardTop, width: CARD_W }}
                  title={isBustimes ? 'Live position (bustimes.org)' : STATUS_LABEL[v.headwayStatus]}
                >
                  <span className="bus-card__eta">
                    {isBustimes ? (
                      'LIVE'
                    ) : (
                      <>
                        {v.headwaySeconds != null && (
                          <span className="bus-card__gap bus-card__gap--ahead" title="Gap to bus ahead">
                            {formatAheadGap(v.headwaySeconds)}
                          </span>
                        )}
                        {v.gapBehindSeconds != null && (
                          <span className="bus-card__gap bus-card__gap--behind" title="Gap to bus behind">
                            {formatBehindGap(v.gapBehindSeconds)}
                          </span>
                        )}
                      </>
                    )}
                  </span>
                  <span className="bus-card__reg">{v.vehicleId}</span>
                  {/*<span className="bus-card__trip">Trip {v.tripId}</span>*/}
                  <span className="bus-card__dest">{v.destinationName}</span>
                </div>
              )
            })}
          </div>
        </div>
      )}

      {selectedStopId && (
        <div className="stop-arrivals-popup">
          <button
            type="button"
            className="stop-arrivals-popup__close"
            onClick={() => setSelectedStopId(null)}
            aria-label="Close arrivals"
          >
            ×
          </button>
          <h3 className="stop-arrivals-popup__title">{arrivalsData?.stopName}</h3>
          {arrivalsLoading && <p className="stop-arrivals-popup__loading">Loading arrivals...</p>}
          {arrivalsError && <p className="stop-arrivals-popup__error">Error: {arrivalsError}</p>}
          {arrivalsData && arrivalsData.arrivals.length === 0 && (
            <p className="stop-arrivals-popup__empty">No arrivals found</p>
          )}
          {arrivalsData && arrivalsData.arrivals.length > 0 && (
            <div className="stop-arrivals-popup__list">
              {arrivalsData.arrivals.slice(0, 10).map((arrival, idx) => (
                <div key={idx} className="stop-arrival-item">
                  <span className="stop-arrival-item__line">{arrival.lineName}</span>
                  <span className="stop-arrival-item__destination">{arrival.destinationName}</span>
                  <span className="stop-arrival-item__time">
                    {arrival.timeToStation
                      ? `${Math.round(arrival.timeToStation / 60)}m`
                      : 'Due'}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  )
}

function formatEndpoints(info) {
  const section = info.routeSections?.[0]
  if (!section) return info.name
  return `${section.originationName} and ${section.destinationName}`
}