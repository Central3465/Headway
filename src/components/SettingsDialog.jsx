import Dialog from './Dialog'
import { DEFAULT_SETTINGS } from '../lib/settings'
import './SettingsDialog.css'

function Segmented({ name, value, options, onChange }) {
  return (
    <div className="segmented" role="radiogroup" aria-label={name}>
      {options.map((o) => (
        <label key={o.value} className={value === o.value ? 'is-active' : ''}>
          <input type="radio" name={name} value={o.value} checked={value === o.value} onChange={() => onChange(o.value)} />
          {o.label}
        </label>
      ))}
    </div>
  )
}

export default function SettingsDialog({ open, onClose, settings, onChange }) {
  const set = (key) => (value) => onChange({ ...settings, [key]: value })

  return (
    <Dialog open={open} onClose={onClose} title="Settings">
      <div className="settings">
        <section>
          <h3>Appearance</h3>
          <div className="settings__row">
            <span>Theme</span>
            <Segmented
              name="Theme"
              value={settings.theme}
              onChange={set('theme')}
              options={[
                { value: 'system', label: 'System' },
                { value: 'light', label: 'Light' },
                { value: 'dark', label: 'Dark' },
              ]}
            />
          </div>
          <div className="settings__row">
            <span>Label buses by</span>
            <Segmented
              name="Label buses by"
              value={settings.label}
              onChange={set('label')}
              options={[
                { value: 'fleet', label: 'Fleet number' },
                { value: 'reg', label: 'Registration' },
              ]}
            />
          </div>
          <div className="settings__row">
            <span>Default view</span>
            <Segmented
              name="Default view"
              value={settings.view}
              onChange={set('view')}
              options={[
                { value: 'diagram', label: 'Diagram' },
                { value: 'list', label: 'List' },
              ]}
            />
          </div>
          <label className="settings__row settings__check">
            <span>
              Show ideal positions
              <small>A ghost marker where a bunched or gapped bus would be if it kept the target headway.</small>
            </span>
            <input type="checkbox" className="switch" checked={settings.showIdeal} onChange={(e) => set('showIdeal')(e.target.checked)} />
          </label>
        </section>

        <section>
          <h3>Live updates</h3>
          <label className="settings__row settings__check">
            <span>Auto-refresh</span>
            <input type="checkbox" className="switch" checked={settings.autoRefresh} onChange={(e) => set('autoRefresh')(e.target.checked)} />
          </label>
          <div className="settings__row">
            <span>Refresh every</span>
            <Segmented
              name="Refresh interval"
              value={settings.refreshSeconds}
              onChange={set('refreshSeconds')}
              options={[15, 20, 30, 60].map((s) => ({ value: s, label: `${s}s` }))}
            />
          </div>
        </section>

        <section>
          <h3>Headway thresholds</h3>
          <p className="settings__hint">
            Compared against the timetabled headway for the current time of day (or the observed headway when no timetable is available).
          </p>
          <label className="settings__slider">
            <span>
              <span className="status-dot" style={{ background: 'var(--bunched)' }} /> Bunched below <strong>{settings.bunchingPercent}%</strong>
            </span>
            <input type="range" min={20} max={80} step={5} value={settings.bunchingPercent} onChange={(e) => set('bunchingPercent')(Number(e.target.value))} />
          </label>
          <label className="settings__slider">
            <span>
              <span className="status-dot" style={{ background: 'var(--gap)' }} /> Gap above <strong>{settings.gapPercent}%</strong>
            </span>
            <input type="range" min={120} max={300} step={10} value={settings.gapPercent} onChange={(e) => set('gapPercent')(Number(e.target.value))} />
          </label>
        </section>

        <footer className="settings__footer">
          <button type="button" className="btn btn--ghost" onClick={() => onChange(DEFAULT_SETTINGS)}>
            Reset to defaults
          </button>
          <button type="button" className="btn btn--primary" onClick={onClose}>
            Done
          </button>
        </footer>
      </div>
    </Dialog>
  )
}
