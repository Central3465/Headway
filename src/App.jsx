import { useCallback, useEffect, useMemo, useState } from 'react'
import { fetchRoutes } from './api'
import { MAX_ROUTES, loadFavorites, loadRoutes, loadSettings, saveFavorites, saveRoutes, saveSettings } from './lib/settings'
import TopBar from './components/TopBar'
import RouteSearch from './components/RouteSearch'
import RouteCard from './components/RouteCard'
import SettingsDialog from './components/SettingsDialog'
import HelpDialog from './components/HelpDialog'
import Icon from './components/Icon'
import './App.css'

const SUGGESTED = ['24', '25', '73', '149', '207', '453']

function RouteChip({ id, info, onClick, onRemove }) {
  return (
    <span className="chip">
      <button type="button" className="chip__main" onClick={onClick} title={info ? `${info.from} ↔ ${info.to}` : undefined}>
        <span className={`route-badge route-badge--sm${/^N\d/.test(id) ? ' route-badge--night' : ''}`}>{id}</span>
        {info && <span className="chip__text">{info.to}</span>}
      </button>
      {onRemove && (
        <button type="button" className="chip__remove" onClick={onRemove} aria-label={`Remove ${id} from favourites`}>
          <Icon name="close" size={12} />
        </button>
      )}
    </span>
  )
}

export default function App() {
  const [routes, setRoutes] = useState(loadRoutes)
  const [favorites, setFavorites] = useState(loadFavorites)
  const [settings, setSettings] = useState(loadSettings)
  const [routeList, setRouteList] = useState([])
  const [dialog, setDialog] = useState(null)

  useEffect(() => {
    const controller = new AbortController()
    fetchRoutes({ signal: controller.signal })
      .then(setRouteList)
      .catch(() => {
        // Search still accepts route numbers typed in full.
      })
    return () => controller.abort()
  }, [])

  useEffect(() => saveRoutes(routes), [routes])
  useEffect(() => saveFavorites(favorites), [favorites])
  useEffect(() => {
    saveSettings(settings)
    if (settings.theme === 'system') document.documentElement.removeAttribute('data-theme')
    else document.documentElement.setAttribute('data-theme', settings.theme)
  }, [settings])

  useEffect(() => {
    const onKey = (e) => {
      if (e.key !== '/' || e.metaKey || e.ctrlKey || e.altKey) return
      if (e.target.closest('input, textarea, select, [contenteditable]')) return
      e.preventDefault()
      document.querySelector('.search__input')?.focus()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const routeInfo = useMemo(() => new Map(routeList.map((r) => [r.id, r])), [routeList])

  const addRoute = useCallback((id) => {
    setRoutes((prev) => {
      if (prev.includes(id)) return prev
      return [id, ...prev].slice(0, MAX_ROUTES)
    })
    // Bring the (possibly existing) card into view.
    requestAnimationFrame(() => document.getElementById(`card-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
  }, [])

  const removeRoute = useCallback((id) => setRoutes((prev) => prev.filter((r) => r !== id)), [])

  const toggleFavorite = useCallback(
    (id) => setFavorites((prev) => (prev.includes(id) ? prev.filter((f) => f !== id) : [...prev, id])),
    [],
  )

  const toggleTheme = () => {
    const systemDark = window.matchMedia?.('(prefers-color-scheme: dark)').matches
    const isDark = settings.theme === 'dark' || (settings.theme === 'system' && systemDark)
    setSettings((s) => ({ ...s, theme: isDark ? 'light' : 'dark' }))
  }

  const quickPicks = favorites.filter((f) => !routes.includes(f))

  return (
    <>
      <TopBar theme={settings.theme} onToggleTheme={toggleTheme} onOpenSettings={() => setDialog('settings')} onOpenHelp={() => setDialog('help')}>
        <RouteSearch routes={routeList} activeRoutes={routes} onAdd={addRoute} disabled={routes.length >= MAX_ROUTES} autoFocus={routes.length === 0} />
      </TopBar>

      <main className="app">
        {quickPicks.length > 0 && routes.length > 0 && (
          <nav className="app__favorites" aria-label="Favourite routes">
            <span>Favourites</span>
            {quickPicks.map((id) => (
              <RouteChip key={id} id={id} info={routeInfo.get(id)} onClick={() => addRoute(id)} />
            ))}
          </nav>
        )}

        {routes.length === 0 ? (
          <section className="welcome">
            <div className="welcome__art" aria-hidden="true">
              <svg viewBox="0 0 320 90">
                <line x1="20" y1="30" x2="300" y2="30" className="welcome__rail" />
                <line x1="20" y1="62" x2="300" y2="62" className="welcome__rail" />
                {[40, 92, 112, 210, 268].map((x, i) => (
                  <rect key={x} x={x - 9} y={24} width={18} height={12} rx={4} className={['ok', 'bunched', 'bunched', 'ok', 'gap'][i]} />
                ))}
                {[70, 150, 230, 290].map((x) => (
                  <rect key={x} x={x - 9} y={56} width={18} height={12} rx={4} className="ok" />
                ))}
              </svg>
            </div>
            <h1>See where London’s buses are bunching</h1>
            <p>
              Search for a route to see every bus on it, the gap between each one, and whether they’re keeping to the timetable. Data from TfL
              iBus, Countdown and bustimes.org, updated live.
            </p>
            {favorites.length > 0 && (
              <div className="welcome__group">
                <h2>Your favourites</h2>
                <div className="welcome__chips">
                  {favorites.map((id) => (
                    <RouteChip key={id} id={id} info={routeInfo.get(id)} onClick={() => addRoute(id)} onRemove={() => toggleFavorite(id)} />
                  ))}
                </div>
              </div>
            )}
            <div className="welcome__group">
              <h2>Try a busy route</h2>
              <div className="welcome__chips">
                {SUGGESTED.map((id) => (
                  <RouteChip key={id} id={id} info={routeInfo.get(id)} onClick={() => addRoute(id)} />
                ))}
              </div>
            </div>
          </section>
        ) : (
          <div className="app__cards">
            {routes.map((id) => (
              <div key={id} id={`card-${id}`} className="app__card-anchor">
                <RouteCard
                  lineId={id}
                  routeInfo={routeInfo.get(id)}
                  settings={settings}
                  isFavorite={favorites.includes(id)}
                  onToggleFavorite={toggleFavorite}
                  onRemove={removeRoute}
                />
              </div>
            ))}
          </div>
        )}
      </main>

      <footer className="app__footer">
        Powered by TfL Open Data · Vehicle data from bustimes.org · Developed by BSIndex
      </footer>

      <SettingsDialog open={dialog === 'settings'} onClose={() => setDialog(null)} settings={settings} onChange={setSettings} />
      <HelpDialog open={dialog === 'help'} onClose={() => setDialog(null)} />
    </>
  )
}
