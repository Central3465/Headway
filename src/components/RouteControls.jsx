import './RouteControls.css'

const TABS = [
  { id: 'routes', label: 'Routes', icon: 'bus' },
  { id: 'options', label: 'Options', icon: 'gear' },
  { id: 'help', label: 'Help & Credits', icon: 'info' },
]

function TabIcon({ icon }) {
  if (icon === 'bus') {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path
          fill="currentColor"
          d="M4 16c0 .88.39 1.67 1 2.22V19a1 1 0 0 0 1 1h1a1 1 0 0 0 1-1v-1h8v1a1 1 0 0 0 1 1h1a1 1 0 0 0 1-1v-.78c.61-.55 1-1.34 1-2.22V6c0-3.5-3.58-4-8-4s-8 .5-8 4zm3.5 1a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3m9 0a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3M18 11H6V6h12z"
        />
      </svg>
    )
  }
  if (icon === 'gear') {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path
          fill="currentColor"
          d="m19.14 12.94.04-.94-.04-.94 2.03-1.58a.5.5 0 0 0 .12-.64l-1.92-3.32a.5.5 0 0 0-.6-.22l-2.39.96a7.3 7.3 0 0 0-1.62-.94l-.36-2.54a.5.5 0 0 0-.5-.42h-3.84a.5.5 0 0 0-.5.42l-.36 2.54c-.59.24-1.13.56-1.62.94l-2.39-.96a.5.5 0 0 0-.6.22L2.67 8.84a.5.5 0 0 0 .12.64l2.03 1.58-.04.94.04.94-2.03 1.58a.5.5 0 0 0-.12.64l1.92 3.32c.14.24.4.32.6.22l2.39-.96c.49.38 1.03.7 1.62.94l.36 2.54c.05.24.26.42.5.42h3.84c.24 0 .45-.18.5-.42l.36-2.54c.59-.24 1.13-.56 1.62-.94l2.39.96c.2.1.46.02.6-.22l1.92-3.32a.5.5 0 0 0-.12-.64zM12 15.5a3.5 3.5 0 1 1 0-7 3.5 3.5 0 0 1 0 7"
        />
      </svg>
    )
  }
  if (icon === 'zap') {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path
          fill="currentColor"
          d="M13 2L3 14h9l-1 8 10-12h-9l1-8z"
        />
      </svg>
    )
  }
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="currentColor"
        d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20m1 15h-2v-6h2zm0-8h-2V7h2z"
      />
    </svg>
  )
}

export default function RouteControls({ activeTab, onTabChange, onRareWorkingsClick, children }) {
  return (
    <div className="controls">
      <nav className="controls__tabs">
        {TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            className={`controls__tab${activeTab === tab.id ? ' is-active' : ''}`}
            onClick={() => onTabChange(tab.id)}
          >
            <TabIcon icon={tab.icon} />
            {tab.label}
          </button>
        ))}
        <button
          type="button"
          className="controls__tab controls__tab--rare-workings"
          onClick={onRareWorkingsClick}
          title="View rare workings"
        >
          <TabIcon icon="zap" />
          Rare Workings
        </button>
      </nav>
      {children}
    </div>
  )
}
