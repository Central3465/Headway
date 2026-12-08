import { formatDelay, formatEta, formatMinutes } from '../lib/format'
import { STATUS, vehicleLabel } from '../lib/headway'
import './BusList.css'

export default function BusList({ directions, settings, selection, onSelect }) {
  return (
    <div className="buslist">
      {directions.map((d) => (
        <section key={d.run} className="buslist__dir">
          <h4>
            <span aria-hidden="true">{d.run === directions[0].run ? '→' : '←'}</span> To {d.destination}
          </h4>
          {d.vehicles.length === 0 ? (
            <p className="buslist__empty">No buses running in this direction right now.</p>
          ) : (
            <div className="buslist__scroll">
              <table>
                <thead>
                  <tr>
                    <th>Bus</th>
                    <th>Status</th>
                    <th>Next stop</th>
                    <th className="num">ETA</th>
                    <th className="num">Gap ahead</th>
                    <th className="num">Gap behind</th>
                    <th className="num">Timetable</th>
                  </tr>
                </thead>
                <tbody>
                  {d.vehicles.map((v) => {
                    const selected = selection?.type === 'bus' && selection.key === v.key
                    const tone = v.gpsOnly ? 'gps' : v.status
                    return (
                      <tr
                        key={v.key}
                        className={selected ? 'is-selected' : ''}
                        tabIndex={0}
                        onClick={() => onSelect(selected ? null : { type: 'bus', key: v.key })}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') onSelect(selected ? null : { type: 'bus', key: v.key })
                        }}
                      >
                        <td>
                          <strong>{vehicleLabel(v, settings)}</strong>
                          <small>{settings.label === 'fleet' && v.fleetCode ? v.reg : v.vehicleType}</small>
                        </td>
                        <td>
                          <span className={`pill tone-${tone}`}>
                            <span className="status-dot" />
                            {v.gpsOnly ? 'GPS only' : STATUS[v.status].label}
                          </span>
                        </td>
                        <td className="buslist__stop">{v.nextStopName ?? '–'}</td>
                        <td className="num">{v.atStand ? 'Stand' : formatEta(v.etaSeconds)}</td>
                        <td className="num">{formatMinutes(v.gapAheadSeconds)}</td>
                        <td className="num">{formatMinutes(v.gapBehindSeconds)}</td>
                        <td className="num">{formatDelay(v.delaySeconds)}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      ))}
    </div>
  )
}
