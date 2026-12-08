import { useNow } from '../hooks/useNow'
import Icon from './Icon'
import './TopBar.css'

const CLOCK = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/London',
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
})

export default function TopBar({ theme, onToggleTheme, onOpenSettings, onOpenHelp, children }) {
  const now = useNow(1000)
  const dark = theme === 'dark' || (theme === 'system' && window.matchMedia?.('(prefers-color-scheme: dark)').matches)

  return (
    <header className="topbar">
      <div className="topbar__inner">
        <a className="topbar__brand" href="./" aria-label="Headway home">
          <img src="/favicon.svg" alt="" width="30" height="30" />
          <span>
            <strong>Headway</strong>
            <small>London bus regularity</small>
          </span>
        </a>
        <div className="topbar__search">{children}</div>
        <div className="topbar__actions">
          <time className="topbar__clock" dateTime={new Date(now).toISOString()}>
            {CLOCK.format(now)}
          </time>
          <button type="button" className="icon-btn" onClick={onToggleTheme} title={dark ? 'Light mode' : 'Dark mode'} aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'}>
            <Icon name={dark ? 'sun' : 'moon'} />
          </button>
          <button type="button" className="icon-btn" onClick={onOpenSettings} title="Settings" aria-label="Settings">
            <Icon name="settings" />
          </button>
          <button type="button" className="icon-btn" onClick={onOpenHelp} title="Help and data sources" aria-label="Help and data sources">
            <Icon name="help" />
          </button>
        </div>
      </div>
    </header>
  )
}
