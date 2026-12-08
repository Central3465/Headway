import { useMemo } from 'react'
import { layoutDiagram } from '../lib/diagram'
import { formatMinutes } from '../lib/format'
import { STATUS, vehicleLabel } from '../lib/headway'
import './LineDiagram.css'

const NAME_MAX = 22

function truncate(name) {
  return name.length > NAME_MAX ? `${name.slice(0, NAME_MAX - 1)}…` : name
}

function activate(handler) {
  return {
    role: 'button',
    tabIndex: 0,
    onClick: handler,
    onKeyDown: (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault()
        handler()
      }
    },
  }
}

function Track({ y, stops, reverse }) {
  if (stops.length === 0) return null
  const x1 = Math.min(...stops.map((s) => s.x))
  const x2 = Math.max(...stops.map((s) => s.x))
  const chevrons = []
  for (let x = x1 + 80; x < x2 - 40; x += 170) chevrons.push(x)
  return (
    <g className="ld__track">
      <line x1={x1} x2={x2} y1={y} y2={y} className="ld__rail" />
      {chevrons.map((x) => (
        <path key={x} d={reverse ? 'M3 -4 L-1 0 L3 4' : 'M-3 -4 L1 0 L-3 4'} transform={`translate(${x} ${y})`} className="ld__chevron" />
      ))}
      {stops.map((s, i) => (
        <circle key={`${s.atco ?? s.code}-${i}`} cx={s.x} cy={y} r={i === 0 || i === stops.length - 1 ? 5 : 3.2} className="ld__stop" />
      ))}
    </g>
  )
}

function Bus({ v, trackY, layout, settings, selected, onSelect }) {
  const { labelW: W, labelH: H } = layout
  const top = v.track === 'top'
  const anchorY = top ? v.labelY + H : v.labelY
  const tone = v.gpsOnly ? 'gps' : v.status
  const showIdeal = settings.showIdeal && v.idealX != null && Math.abs(v.idealX - v.x) > 6
  const group = v.standGroup?.length > 1 ? v.standGroup : null
  const title = group
    ? `At stand: ${group.map((g) => vehicleLabel(g, settings)).join(', ')}`
    : `${vehicleLabel(v, settings)} · ${STATUS[v.status].label}${v.nextStopName ? ` · next: ${v.nextStopName}` : ''}`

  return (
    <g className={`ld__bus tone-${tone}${selected ? ' is-selected' : ''}${v.gpsOnly ? ' is-gps' : ''}`}>
      {showIdeal && (
        <g className="ld__ideal">
          <line x1={v.idealX} x2={v.x} y1={trackY} y2={trackY} />
          <circle cx={v.idealX} cy={trackY} r={6} />
        </g>
      )}
      <g className="ld__move" style={{ transform: `translateX(${v.x}px)` }}>
        <line x1={0} x2={0} y1={trackY + (top ? -7 : 7)} y2={anchorY} className="ld__stem" />
        <g {...activate(onSelect)} aria-label={title} className="ld__hit">
          <title>{title}</title>
          <rect x={-9} y={trackY - 6} width={18} height={12} rx={4} className="ld__marker" />
          <path d={top ? 'M-2 -3 L2 0 L-2 3' : 'M2 -3 L-2 0 L2 3'} transform={`translate(0 ${trackY})`} className="ld__marker-arrow" />
          <g transform={`translate(${-W / 2} ${v.labelY})`}>
            <rect width={W} height={H} rx={7} className="ld__label" />
            <rect width={4} height={H - 10} x={4} y={5} rx={2} className="ld__label-accent" />
            <text x={13} y={14} className="ld__label-name">
              {group ? `${group.length} at stand` : vehicleLabel(v, settings)}
            </text>
            <text x={13} y={27} className="ld__label-gap">
              {group ? (
                `next ${vehicleLabel(v, settings)}`
              ) : v.atStand ? (
                'at stand'
              ) : (
                <>
                  <tspan>↑{v.gapAheadSeconds == null ? '–' : formatMinutes(v.gapAheadSeconds)}</tspan>
                  <tspan dx={6}>↓{v.gapBehindSeconds == null ? '–' : formatMinutes(v.gapBehindSeconds)}</tspan>
                </>
              )}
            </text>
          </g>
        </g>
      </g>
    </g>
  )
}

export default function LineDiagram({ directions, settings, fit, selection, onSelect }) {
  const layout = useMemo(() => layoutDiagram(directions), [directions])
  const { width, height, trackA, trackB, axisStops, bottomStops, vehicles } = layout

  return (
    <div className={`ld${fit ? ' ld--fit' : ''}`}>
      <svg
        className="ld__svg"
        viewBox={`0 0 ${width} ${height}`}
        width={fit ? '100%' : width}
        height={fit ? undefined : height}
        role="group"
        aria-label="Route diagram"
      >
        <Track y={trackA} stops={axisStops} />
        {trackB != null && <Track y={trackB} stops={bottomStops} reverse />}

        <g className="ld__names">
          {axisStops.map((s, i) => {
            const selected = selection?.type === 'stop' && selection.index === i
            return (
              <g
                key={`${s.atco}-${i}`}
                className={`ld__name${selected ? ' is-selected' : ''}${s.interchanges.length ? ' is-interchange' : ''}`}
                transform={`translate(${s.x} ${trackA + 12}) rotate(90)`}
                {...activate(() => onSelect(selected ? null : { type: 'stop', index: i, pairs: s.pairs }))}
                aria-label={`${s.name}: show arrivals`}
              >
                <title>{s.name}</title>
                <rect x={-3} y={-9} width={136} height={18} rx={4} className="ld__name-hit" />
                <text x={2} y={4}>
                  {truncate(s.name)}
                </text>
              </g>
            )
          })}
        </g>

        {vehicles.map((v) => (
          <Bus
            key={v.key}
            v={v}
            trackY={v.track === 'top' ? trackA : trackB}
            layout={layout}
            settings={settings}
            selected={selection?.type === 'bus' && selection.key === v.key}
            onSelect={() => onSelect(selection?.type === 'bus' && selection.key === v.key ? null : { type: 'bus', key: v.key })}
          />
        ))}
      </svg>
    </div>
  )
}
