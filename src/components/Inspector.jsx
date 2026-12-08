import { useEffect, useState } from 'react'
import { fetchStopArrivals } from '../api'
import { useNow } from '../hooks/useNow'
import { formatAgo, formatDelay, formatDuration, formatEta } from '../lib/format'
import { STATUS, vehicleLabel } from '../lib/headway'
import Icon from './Icon'
import './Inspector.css'

const SOURCE_NAMES = { countdown: 'TfL Countdown', bustimes: 'bustimes.org GPS' }

function BusDetails({ bus, direction, generatedAt, settings }) {
  const now = useNow(1000)
  const elapsed = Math.max(0, (now - generatedAt) / 1000)
  const eta = bus.etaSeconds == null ? null : Math.max(0, bus.etaSeconds - elapsed)
  const tone = bus.gpsOnly ? 'gps' : bus.status

  return (
    <div className="inspector__body">
      <div className="inspector__title">
        <span className={`inspector__bus tone-${tone}`}>
          <Icon name="bus" size={20} />
        </span>
        <div>
          <h3>
            {vehicleLabel(bus, settings)}
            {bus.reg && settings.label === 'fleet' && bus.fleetCode && <small>{bus.reg}</small>}
          </h3>
          <p>{[bus.vehicleType, `to ${bus.destination ?? direction.destination}`].filter(Boolean).join(' · ')}</p>
        </div>
        <span className={`pill tone-${tone}`}>
          <span className="status-dot" />
          {bus.gpsOnly ? 'GPS only' : STATUS[bus.status].label}
        </span>
      </div>
      <dl className="inspector__grid">
        <div>
          <dt>Next stop</dt>
          <dd>{bus.nextStopName ?? '–'}</dd>
        </div>
        <div>
          <dt>{bus.atStand ? 'Departs' : 'Arriving'}</dt>
          <dd>{formatEta(eta)}</dd>
        </div>
        <div>
          <dt>Gap to bus ahead</dt>
          <dd>
            {formatDuration(bus.gapAheadSeconds)}
            {bus.gapMethod === 'estimated' && <small> est.</small>}
          </dd>
        </div>
        <div>
          <dt>Gap to bus behind</dt>
          <dd>{formatDuration(bus.gapBehindSeconds)}</dd>
        </div>
        <div>
          <dt>Target headway</dt>
          <dd>{formatDuration(direction.target)}</dd>
        </div>
        <div>
          <dt>Against timetable</dt>
          <dd>{formatDelay(bus.delaySeconds)}</dd>
        </div>
        <div>
          <dt>Last GPS fix</dt>
          <dd>{bus.seenAt ? formatAgo(now - bus.seenAt) : '–'}</dd>
        </div>
        <div>
          <dt>Sources</dt>
          <dd>{bus.sources.map((s) => SOURCE_NAMES[s] ?? s).join(', ')}</dd>
        </div>
      </dl>
      {bus.url && (
        <a className="inspector__link" href={bus.url} target="_blank" rel="noreferrer">
          Vehicle history on bustimes.org <Icon name="external" size={14} />
        </a>
      )}
    </div>
  )
}

function StopBoard({ stop, lineId }) {
  const [state, setState] = useState({ loading: true, data: null, error: null })

  useEffect(() => {
    const controller = new AbortController()
    const load = () =>
      fetchStopArrivals(stop.code, { signal: controller.signal })
        .then((data) => setState({ loading: false, data, error: null }))
        .catch((error) => {
          if (error.name !== 'AbortError') setState((s) => ({ ...s, loading: false, error }))
        })
    load()
    const id = setInterval(load, 30000)
    return () => {
      controller.abort()
      clearInterval(id)
    }
  }, [stop.code])

  const arrivals = state.data?.arrivals ?? []
  return (
    <div className="board">
      <h4>
        {state.data?.indicator && <span className="board__indicator">{state.data.indicator}</span>}
        {stop.label}
      </h4>
      {state.loading && !state.data && <p className="board__muted">Loading arrivals…</p>}
      {state.error && <p className="board__muted">Couldn’t load arrivals: {state.error.message}</p>}
      {state.data && arrivals.length === 0 && <p className="board__muted">No buses due in the next 30 minutes.</p>}
      {arrivals.length > 0 && (
        <ul>
          {arrivals.slice(0, 8).map((a, i) => (
            <li key={`${a.line}-${a.time}-${i}`} className={a.line?.toUpperCase() === lineId ? 'is-route' : ''}>
              <span className="route-badge route-badge--sm">{a.line}</span>
              <span className="board__dest">{a.destination}</span>
              <span className="board__time">{a.seconds < 30 ? 'Due' : `${Math.round(a.seconds / 60)} min`}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function StopDetails({ stop, lineId, directions }) {
  const boards = [
    { code: stop.code, label: `Towards ${directions[0]?.destination}` },
    ...stop.pairs.filter((p) => p.code && p.code !== stop.code).slice(0, 1).map((p) => ({ code: p.code, label: `Towards ${directions[1]?.destination}` })),
  ].filter((b) => b.code)

  return (
    <div className="inspector__body">
      <div className="inspector__title">
        <div>
          <h3>{stop.name}</h3>
          <p>
            {stop.code ? `Stop code ${stop.code}` : 'Stop'}
            {stop.interchanges.length > 0 && ` · Change for ${stop.interchanges.join(', ')}`}
          </p>
        </div>
      </div>
      <div className="inspector__boards">
        {boards.map((b) => (
          <StopBoard key={b.code} stop={b} lineId={lineId} />
        ))}
      </div>
    </div>
  )
}

export default function Inspector({ selection, directions, lineId, generatedAt, settings, onClose }) {
  let content = null
  if (selection.type === 'bus') {
    const direction = directions.find((d) => d.vehicles.some((v) => v.key === selection.key))
    const bus = direction?.vehicles.find((v) => v.key === selection.key)
    content = bus ? (
      <BusDetails bus={bus} direction={direction} generatedAt={generatedAt} settings={settings} />
    ) : (
      <p className="inspector__gone">This bus is no longer being tracked: it may have finished its trip.</p>
    )
  } else if (selection.type === 'stop') {
    const stop = directions[0]?.stops[selection.index]
    const pairs = selection.pairs ?? []
    content = stop ? <StopDetails stop={{ ...stop, pairs }} lineId={lineId} directions={directions} /> : null
  }

  return (
    <aside className="inspector" aria-live="polite">
      <button type="button" className="icon-btn inspector__close" onClick={onClose} aria-label="Close details">
        <Icon name="close" />
      </button>
      {content}
    </aside>
  )
}
