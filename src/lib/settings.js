export const MAX_ROUTES = 6

export const DEFAULT_SETTINGS = {
  theme: 'system', // 'system' | 'light' | 'dark'
  autoRefresh: true,
  refreshSeconds: 20,
  bunchingPercent: 50, // gap below this % of the target headway = bunched
  gapPercent: 150, // gap above this % of the target headway = gap
  label: 'fleet', // 'fleet' | 'reg'
  showIdeal: true,
  view: 'diagram', // 'diagram' | 'list'
}

const KEYS = {
  routes: 'headway:v2:routes',
  favorites: 'headway:v2:favorites',
  settings: 'headway:v2:settings',
}

function read(key) {
  try {
    const raw = localStorage.getItem(key)
    return raw == null ? undefined : JSON.parse(raw)
  } catch {
    return undefined
  }
}

function write(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    // Storage full or disabled: settings just won't persist.
  }
}

export function normalizeRouteId(value) {
  return String(value ?? '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 6)
}

function cleanRouteList(list) {
  if (!Array.isArray(list)) return []
  return [...new Set(list.map(normalizeRouteId).filter(Boolean))]
}

export function loadRoutes() {
  const fromUrl = new URLSearchParams(window.location.search).get('routes')
  if (fromUrl) return cleanRouteList(fromUrl.split(',')).slice(0, MAX_ROUTES)
  // v1 stored routes under "headway_routes".
  return cleanRouteList(read(KEYS.routes) ?? read('headway_routes')).slice(0, MAX_ROUTES)
}

export function saveRoutes(routes) {
  write(KEYS.routes, routes)
  const url = new URL(window.location.href)
  if (routes.length) url.searchParams.set('routes', routes.join(','))
  else url.searchParams.delete('routes')
  window.history.replaceState(null, '', url)
}

export function loadFavorites() {
  return cleanRouteList(read(KEYS.favorites) ?? read('headway_favorites'))
}

export function saveFavorites(favorites) {
  write(KEYS.favorites, favorites)
}

export function loadSettings() {
  const saved = read(KEYS.settings)
  if (saved) return { ...DEFAULT_SETTINGS, ...saved }
  const legacy = read('headway_options')
  if (legacy) {
    return {
      ...DEFAULT_SETTINGS,
      theme: legacy.theme ?? DEFAULT_SETTINGS.theme,
      autoRefresh: legacy.autoRefresh ?? DEFAULT_SETTINGS.autoRefresh,
      refreshSeconds: legacy.refreshSeconds ?? DEFAULT_SETTINGS.refreshSeconds,
    }
  }
  return DEFAULT_SETTINGS
}

export function saveSettings(settings) {
  write(KEYS.settings, settings)
}
