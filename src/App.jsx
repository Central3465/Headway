import { useCallback, useEffect, useRef, useState } from 'react'
import Header from './components/Header'
import RouteControls from './components/RouteControls'
import RoutesInputPanel from './components/RoutesInputPanel'
import OptionsPanel from './components/OptionsPanel'
import HelpPanel from './components/HelpPanel'
import RouteDiagram from './components/RouteDiagram'
import { fetchRouteBundle, fetchLineArrivals, getBustimesRouteId, fetchBustimesVehicles } from './api'
import './App.css'

const DEFAULT_OPTIONS = {
  avgStopSeconds: 75,
  autoRefresh: true,
  refreshSeconds: 30,
  showDirection: 'all', // 'all', 'inbound', 'outbound'
  theme: 'system', // 'system', 'light', 'dark'
}

const ARRIVALS_CACHE_MS = 2 * 60 * 1000
const MAX_ROUTES = 8
const FAVORITES_KEY = 'headway_favorites'

function normalizeRoute(value) {
  return value.trim().toUpperCase()
}

// Load saved routes from localStorage
function loadSavedRoutes() {
  try {
    const saved = localStorage.getItem('headway_routes')
    if (saved) {
      const routes = JSON.parse(saved)
      if (Array.isArray(routes) && routes.length > 0) {
        // Pad or trim to MAX_ROUTES
        const result = Array(MAX_ROUTES).fill('')
        routes.slice(0, MAX_ROUTES).forEach((r, i) => {
          result[i] = r
        })
        return result
      }
    }
  } catch (e) {
    console.error('Failed to load saved routes:', e)
  }
  return Array(MAX_ROUTES).fill('')
}

// Save routes to localStorage
function saveToLocalStorage(routes) {
  try {
    localStorage.setItem('headway_routes', JSON.stringify(routes.filter(Boolean)))
  } catch (e) {
    console.error('Failed to save routes:', e)
  }
}

// Load favorites from localStorage
function loadFavorites() {
  try {
    const saved = localStorage.getItem(FAVORITES_KEY)
    if (saved) {
      const favorites = JSON.parse(saved)
      if (Array.isArray(favorites)) {
        return favorites
      }
    }
  } catch (e) {
    console.error('Failed to load favorites:', e)
  }
  return []
}

// Save favorite to localStorage
function saveFavorite(route) {
  try {
    const favorites = loadFavorites()
    if (!favorites.includes(route)) {
      favorites.push(route)
      localStorage.setItem(FAVORITES_KEY, JSON.stringify(favorites))
    }
  } catch (e) {
    console.error('Failed to save favorite:', e)
  }
}

// Remove favorite from localStorage
function removeFavorite(route) {
  try {
    const favorites = loadFavorites()
    const filtered = favorites.filter((f) => f !== route)
    localStorage.setItem(FAVORITES_KEY, JSON.stringify(filtered))
  } catch (e) {
    console.error('Failed to remove favorite:', e)
  }
}

// Check if route is a favorite
function isFavorite(route) {
  const favorites = loadFavorites()
  return favorites.includes(route)
}

// Load saved options from localStorage
function loadSavedOptions() {
  try {
    const saved = localStorage.getItem('headway_options')
    if (saved) {
      const options = JSON.parse(saved)
      return { ...DEFAULT_OPTIONS, ...options }
    }
  } catch (e) {
    console.error('Failed to load saved options:', e)
  }
  return DEFAULT_OPTIONS
}

// Save options to localStorage
function saveOptionsToLocalStorage(options) {
  try {
    localStorage.setItem('headway_options', JSON.stringify(options))
  } catch (e) {
    console.error('Failed to save options:', e)
  }
}

// Apply theme to document
function applyTheme(theme) {
  const root = document.documentElement
  root.setAttribute('data-theme', theme)
}

export default function App() {
  const [activeTab, setActiveTab] = useState('routes')
  const [routeInputs, setRouteInputs] = useState(loadSavedRoutes)
  const [submittedRoutes, setSubmittedRoutes] = useState([])
  const [routeState, setRouteState] = useState({})
  const [options, setOptions] = useState(() => {
    const saved = loadSavedOptions()
    applyTheme(saved.theme)
    return saved
  })

  const routeStateRef = useRef(routeState)
  routeStateRef.current = routeState
  const arrivalsCacheRef = useRef({})

  // Save routes to localStorage when submittedRoutes changes
  useEffect(() => {
    saveToLocalStorage(submittedRoutes)
  }, [submittedRoutes])

  // Save options and apply theme when options change
  useEffect(() => {
    saveOptionsToLocalStorage(options)
    applyTheme(options.theme)
  }, [options])

  // bustimes.org is a best-effort supplementary source: silently do nothing
  // if a route has no matching London service, or a lookup/poll fails.
  const loadBustimesVehicles = useCallback(async (routeId) => {
    let serviceId = routeStateRef.current[routeId]?.data?.bustimesServiceId
    try {
      if (!serviceId) {
        const matches = await getBustimesRouteId(routeId)
        serviceId = matches[0]?.id
        if (!serviceId) return
      }
      const bustimesVehicles = await fetchBustimesVehicles(serviceId)
      const THREE_MINUTES_MS = 3 * 60 * 1000
      const now = Date.now()
      const recentVehicles = bustimesVehicles.filter(vehicle => {
        const vehicleTime = new Date(vehicle.datetime).getTime()
        return (now - vehicleTime) < THREE_MINUTES_MS
      })
      setRouteState((prev) => {
        const entry = prev[routeId]
        if (!entry || !entry.data) return prev
        return { ...prev, [routeId]: { ...entry, data: { ...entry.data, bustimesServiceId: serviceId, bustimesVehicles: recentVehicles } } }
      })
    } catch {
      // Ignore
    }
  }, [])

  const loadRoute = useCallback(async (routeId) => {
    setRouteState((prev) => ({
      ...prev,
      [routeId]: { status: 'loading', error: null, data: prev[routeId]?.data ?? null },
    }))
    try {
      const data = await fetchRouteBundle(routeId)
      if (data.arrivals?.length > 0) {
        arrivalsCacheRef.current[routeId] = { arrivals: data.arrivals, timestamp: Date.now() }
      } else {
        delete arrivalsCacheRef.current[routeId]
      }
      setRouteState((prev) => ({ ...prev, [routeId]: { status: 'ready', error: null, data } }))
      loadBustimesVehicles(routeId)
    } catch (err) {
      setRouteState((prev) => ({
        ...prev,
        [routeId]: { status: 'error', error: err.message, data: prev[routeId]?.data ?? null },
      }))
    }
  }, [loadBustimesVehicles])

  const refreshArrivals = useCallback(async (routeId) => {
    const current = routeStateRef.current[routeId]
    if (!current || current.status !== 'ready' || !current.data) return
    try {
      const fetched = await fetchLineArrivals(routeId)
      const now = Date.now()
      let arrivals = fetched
      if (fetched.length > 0) {
        arrivalsCacheRef.current[routeId] = { arrivals: fetched, timestamp: now }
      } else {
        // TfL sometimes returns an empty list for a live route; ride out
        // short gaps by keeping the last known positions for up to 2 minutes.
        const cached = arrivalsCacheRef.current[routeId]
        if (cached && now - cached.timestamp < ARRIVALS_CACHE_MS) {
          arrivals = cached.arrivals
        }
      }
      setRouteState((prev) => {
        const entry = prev[routeId]
        if (!entry || !entry.data) return prev
        return { ...prev, [routeId]: { ...entry, data: { ...entry.data, arrivals } } }
      })
    } catch {
      // Keep showing the last known positions if a background refresh fails.
    }
  }, [])

  const handleUpdate = useCallback(() => {
    const ids = [...new Set(routeInputs.map(normalizeRoute).filter(Boolean))]
    setSubmittedRoutes(ids)
    ids.forEach((id) => {
      const existing = routeStateRef.current[id]
      if (!existing || existing.status === 'error') loadRoute(id)
    })
  }, [routeInputs, loadRoute])

  const handleClearAll = useCallback(() => {
    setRouteInputs(Array(MAX_ROUTES).fill(''))
    setSubmittedRoutes([])
    setRouteState({})
    saveToLocalStorage([])
  }, [])

  const handleRemoveRoute = useCallback((routeId) => {
    setSubmittedRoutes((prev) => prev.filter((id) => id !== routeId))
    setRouteInputs((prev) => prev.map((v) => (normalizeRoute(v) === routeId ? '' : v)))
    setRouteState((prev) => {
      const next = { ...prev }
      delete next[routeId]
      return next
    })
    delete arrivalsCacheRef.current[routeId]
  }, [])

  const handleRouteNumberChange = useCallback((index, value) => {
    setRouteInputs((prev) => prev.map((v, i) => (i === index ? value : v)))
  }, [])

  const handleClearRouteInput = useCallback((index) => {
    setRouteInputs((prev) => prev.map((v, i) => (i === index ? '' : v)))
  }, [])

  const handleToggleFavorite = useCallback((routeId) => {
    if (isFavorite(routeId)) {
      removeFavorite(routeId)
    } else {
      saveFavorite(routeId)
    }
    // Force re-render by updating a dummy state
    setRouteInputs((prev) => [...prev])
  }, [])

  const handleQuickSelectFavorite = useCallback((routeId) => {
    // Find first empty slot or use first slot
    const emptyIndex = routeInputs.findIndex((v) => !v.trim())
    const targetIndex = emptyIndex >= 0 ? emptyIndex : 0
    setRouteInputs((prev) => prev.map((v, i) => (i === targetIndex ? routeId : v)))
  }, [routeInputs])

  useEffect(() => {
    if (!options.autoRefresh || submittedRoutes.length === 0) return undefined
    const id = setInterval(() => {
      submittedRoutes.forEach((routeId) => {
        refreshArrivals(routeId)
        loadBustimesVehicles(routeId)
      })
    }, options.refreshSeconds * 1000)
    return () => clearInterval(id)
  }, [options.autoRefresh, options.refreshSeconds, submittedRoutes, refreshArrivals, loadBustimesVehicles])

  return (
    <>
      <Header />

      <RouteControls activeTab={activeTab} onTabChange={setActiveTab}>
        {activeTab === 'routes' && (
          <RoutesInputPanel
            routeNumbers={routeInputs}
            onRouteNumberChange={handleRouteNumberChange}
            onClearRoute={handleClearRouteInput}
            onUpdate={handleUpdate}
            onClearAll={handleClearAll}
            favorites={loadFavorites()}
            onToggleFavorite={handleToggleFavorite}
            onQuickSelectFavorite={handleQuickSelectFavorite}
          />
        )}
        {activeTab === 'options' && <OptionsPanel options={options} onChange={setOptions} routes={submittedRoutes} />}
        {activeTab === 'help' && <HelpPanel />}
      </RouteControls>

      {submittedRoutes.length === 0 && activeTab === 'routes' && (
        <p className="empty-state">Enter a route number above and click Update Diagrams to start tracking buses.</p>
      )}

      {submittedRoutes.map((routeId) => (
        <RouteDiagram
          key={routeId}
          lineId={routeId}
          status={routeState[routeId]?.status ?? 'loading'}
          error={routeState[routeId]?.error}
          data={routeState[routeId]?.data}
          options={options}
          onRetry={() => loadRoute(routeId)}
          onRemove={() => handleRemoveRoute(routeId)}
          onToggleFavorite={handleToggleFavorite}
          isFavorited={isFavorite(routeId)}
        />
      ))}

      <section id="spacer" />
    </>
  )
}
