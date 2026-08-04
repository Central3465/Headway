import './OptionsPanel.css'

export default function OptionsPanel({ options, onChange, routes = [] }) {
  const update = (key, value) => onChange({ ...options, [key]: value })

  return (
    <div className="options">
      <div className="options__field">
        <label htmlFor="opt-stop-seconds">Average time between stops (seconds)</label>
        <input
          id="opt-stop-seconds"
          type="number"
          min={20}
          max={240}
          value={options.avgStopSeconds}
          onChange={(e) => update('avgStopSeconds', Number(e.target.value) || 20)}
        />
        <p>Used to estimate how far a bus is between two stops when placing it on the diagram.</p>
      </div>

      <div className="options__field options__field--row">
        <label htmlFor="opt-auto-refresh">Auto-refresh live positions</label>
        <input
          id="opt-auto-refresh"
          type="checkbox"
          checked={options.autoRefresh}
          onChange={(e) => update('autoRefresh', e.target.checked)}
        />
      </div>

      <div className="options__field">
        <label htmlFor="opt-refresh-seconds">Refresh interval (seconds)</label>
        <input
          id="opt-refresh-seconds"
          type="number"
          min={10}
          max={120}
          disabled={!options.autoRefresh}
          value={options.refreshSeconds}
          onChange={(e) => update('refreshSeconds', Number(e.target.value) || 10)}
        />
      </div>

      <div className="options__field">
        <label htmlFor="opt-theme">Theme</label>
        <select
          id="opt-theme"
          value={options.theme}
          onChange={(e) => update('theme', e.target.value)}
        >
          <option value="system">System default</option>
          <option value="light">Light</option>
          <option value="dark">Dark</option>
        </select>
        <p>Choose your preferred color theme for the application.</p>
      </div>
    </div>
  )
}
