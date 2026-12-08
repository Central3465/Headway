import { useMemo, useState } from 'react'
import { useLiveRoute } from '../hooks/useLiveRoute'
import { useNow } from '../hooks/useNow'
import { analyseDirection } from '../lib/headway'
import { formatAgo, formatDuration } from '../lib/format'
import Icon from './Icon'
import LineDiagram from './LineDiagram'
import BusList from './BusList'
import Inspector from './Inspector'
import './RouteCard.css'

function DirectionStats({ d, arrow }) {
  const targetLabel = d.scheduledHeadwaySeconds ? 'Timetabled' : 'Target'
  return (
    <div className="stats__dir">
      <div className="stats__dest">
        <span className="stats__arrow" aria-hidden="true">
          {arrow}
        </span>
        <span>
          <small>To</small> {d.destination}
        </span>
      </div>
      <dl className="stats__figures">
        <div>
          <dt>Buses</dt>
          <dd>
            {d.inService}
            {d.counts.stand > 0 && <small> +{d.counts.stand} at stand</small>}
          </dd>
        </div>
        <div title={d.scheduledHeadwaySeconds ? 'From today’s timetable, around now' : 'No timetable available: using the observed headway'}>
          <dt>{targetLabel}</dt>
          <dd>{formatDuration(d.target)}</dd>
        </div>
        <div title="Median gap between consecutive buses right now">
          <dt>Actual</dt>
          <dd>{formatDuration(d.observedHeadwaySeconds)}</dd>
        </div>
        <div title="Share of buses within the headway thresholds">
          <dt>Regular</dt>
          <dd>{d.regularity == null ? '–' : `${d.regularity}%`}</dd>
        </div>
      </dl>
      <div className="stats__pills">
        {d.counts.bunched > 0 && (
          <span className="pill tone-bunched">
            <span className="status-dot" />
            {d.counts.bunched} bunched
          </span>
        )}
        {d.counts.gap > 0 && (
          <span className="pill tone-gap">
            <span className="status-dot" />
            {d.counts.gap} {d.counts.gap === 1 ? 'gap' : 'gaps'}
          </span>
        )}
        {d.counts.bunched === 0 && d.counts.gap === 0 && d.inService > 1 && (
          <span className="pill tone-ok">
            <span className="status-dot" />
            Running evenly
          </span>
        )}
      </div>
    </div>
  )
}

function Skeleton() {
  return (
    <div className="route-card__skeleton" aria-hidden="true">
      <div />
      <div />
      <div />
    </div>
  )
}

export default function RouteCard({ lineId, routeInfo, settings, isFavorite, onToggleFavorite, onRemove }) {
  const { data, error, loading, fetchedAt, reload } = useLiveRoute(lineId, {
    refreshMs: settings.refreshSeconds * 1000,
    autoRefresh: settings.autoRefresh,
  })
  const now = useNow(1000)
  const [view, setView] = useState(settings.view)
  const [fit, setFit] = useState(false)
  const [selection, setSelection] = useState(null)
  const [showDisruptions, setShowDisruptions] = useState(false)

  const directions = useMemo(() => (data ? data.directions.map((d) => analyseDirection(d, settings)) : []), [data, settings])
  const totalBuses = directions.reduce((n, d) => n + d.vehicles.length, 0)
  const night = /^N\d/.test(lineId)
  const stale = error && data
  const fatal = error && !data

  return (
    <article className="route-card" aria-labelledby={`route-${lineId}`}>
      <header className="route-card__head">
        <span className={`route-badge${night ? ' route-badge--night' : ''}`} id={`route-${lineId}`}>
          {lineId}
        </span>
        <div className="route-card__title">
          <h2>{routeInfo ? `${routeInfo.from} ↔ ${routeInfo.to}` : `Route ${lineId}`}</h2>
          <p className="route-card__meta">
            {loading && !data ? (
              'Loading live data…'
            ) : stale ? (
              <span className="route-card__stale">
                <Icon name="warning" size={14} /> Update failed: showing data from {formatAgo(now - fetchedAt)}
              </span>
            ) : data ? (
              <>
                <span className={`route-card__live${loading ? ' is-loading' : ''}`} />
                {totalBuses} {totalBuses === 1 ? 'bus' : 'buses'} · updated {formatAgo(now - fetchedAt)}
              </>
            ) : null}
          </p>
        </div>

        <div className="route-card__actions">
          {data && (
            <div className="route-card__toggle" role="group" aria-label="View">
              <button type="button" className="icon-btn" aria-pressed={view === 'diagram'} onClick={() => setView('diagram')} title="Diagram">
                <Icon name="diagram" />
              </button>
              <button type="button" className="icon-btn" aria-pressed={view === 'list'} onClick={() => setView('list')} title="List">
                <Icon name="list" />
              </button>
            </div>
          )}
          {data && view === 'diagram' && (
            <button type="button" className="icon-btn" aria-pressed={fit} onClick={() => setFit((f) => !f)} title={fit ? 'Actual size' : 'Fit to width'}>
              <Icon name="fit" />
            </button>
          )}
          <button type="button" className="icon-btn" onClick={reload} title="Refresh now" aria-label="Refresh now">
            <Icon name="refresh" className={loading ? 'spin' : ''} />
          </button>
          <button
            type="button"
            className={`icon-btn route-card__fav${isFavorite ? ' is-active' : ''}`}
            onClick={() => onToggleFavorite(lineId)}
            title={isFavorite ? 'Remove from favourites' : 'Add to favourites'}
            aria-label={isFavorite ? `Remove route ${lineId} from favourites` : `Add route ${lineId} to favourites`}
            aria-pressed={isFavorite}
          >
            <Icon name={isFavorite ? 'star' : 'starOutline'} />
          </button>
          {data?.bustimesUrl && (
            <a className="icon-btn" href={data.bustimesUrl} target="_blank" rel="noreferrer" title="Timetable on bustimes.org" aria-label="Timetable on bustimes.org">
              <Icon name="external" />
            </a>
          )}
          <button type="button" className="icon-btn" onClick={() => onRemove(lineId)} title="Remove route" aria-label={`Remove route ${lineId}`}>
            <Icon name="close" />
          </button>
        </div>
      </header>

      {data?.disruptions?.length > 0 && (
        <div className="route-card__alert">
          <Icon name="warning" size={16} />
          <div>
            <button type="button" onClick={() => setShowDisruptions((s) => !s)} aria-expanded={showDisruptions}>
              {data.disruptions[0].severity}
              {data.disruptions.length > 1 && ` (+${data.disruptions.length - 1} more)`}
              <span>{showDisruptions ? 'Hide' : 'Details'}</span>
            </button>
            {showDisruptions &&
              data.disruptions.map((d, i) => (
                <p key={i}>{d.description || d.severity}</p>
              ))}
          </div>
        </div>
      )}

      {fatal && (
        <div className="route-card__error">
          <p>
            <strong>{error.status === 404 ? 'Route not found.' : 'Couldn’t load this route.'}</strong> {error.message}
          </p>
          {error.status !== 404 && (
            <button type="button" className="btn" onClick={reload}>
              Try again
            </button>
          )}
        </div>
      )}

      {!data && !fatal && <Skeleton />}

      {data && (
        <>
          <div className="stats">
            {directions.map((d, i) => (
              <DirectionStats key={d.run} d={d} arrow={i === 0 ? '→' : '←'} />
            ))}
          </div>

          {totalBuses === 0 && (
            <p className="route-card__quiet">
              No buses are running on route {lineId} right now{night ? ': night routes run from around midnight' : ''}.
            </p>
          )}

          <div className="route-card__body">
            {view === 'diagram' ? (
              <LineDiagram directions={directions} settings={settings} fit={fit} selection={selection} onSelect={setSelection} />
            ) : (
              <BusList directions={directions} settings={settings} selection={selection} onSelect={setSelection} />
            )}
          </div>

          {selection && (
            <Inspector
              selection={selection}
              directions={directions}
              lineId={lineId}
              generatedAt={data.generatedAt}
              settings={settings}
              onClose={() => setSelection(null)}
            />
          )}

          <footer className="route-card__sources">
            {Object.entries({ countdown: 'Countdown', bustimes: 'bustimes.org', tflStatus: 'TfL status' }).map(([key, label]) => (
              <span key={key} className={data.sources[key] === 'ok' ? 'is-ok' : 'is-down'} title={data.sources[key] === 'ok' ? `${label}: OK` : `${label}: ${data.sources[key]}`}>
                {label}
              </span>
            ))}
            {data.scheduledHeadwaySource === 'average' && <span className="is-note">Target headway is a whole-day average</span>}
          </footer>
        </>
      )}
    </article>
  )
}
