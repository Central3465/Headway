// iBus static data: TfL's published bus stop sequences for every route.
// https://bus.data.tfl.gov.uk/stops-sequences/bus-sequences.csv
//
// The file is ~6 MB and changes at most every few days, so it is downloaded
// once, kept on disk, and refreshed in the background once a day. If TfL is
// unreachable the last copy on disk is used.

import { mkdir, readFile, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseCsv } from '../lib/csv.js'
import { osgbToWgs84 } from '../lib/osgb.js'
import { fetchUpstream, UpstreamError } from '../lib/http.js'

const SEQUENCES_URL = 'https://bus.data.tfl.gov.uk/stops-sequences/bus-sequences.csv'
const REFRESH_MS = 24 * 60 * 60 * 1000
const CACHE_DIR = process.env.HEADWAY_CACHE_DIR || path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '.cache')
const CACHE_FILE = path.join(CACHE_DIR, 'bus-sequences.csv')

// TfL marks interchanges with suffixes on the stop name.
const INTERCHANGE_MARKERS = [
  ['<>', 'underground'],
  ['#', 'rail'],
  ['>T<', 'tram'],
  ['>R<', 'river'],
]

export function cleanStopName(raw) {
  let name = raw
  const interchanges = []
  for (const [marker, kind] of INTERCHANGE_MARKERS) {
    if (name.includes(marker)) {
      interchanges.push(kind)
      name = name.split(marker).join('')
    }
  }
  return { name: name.replace(/\s+/g, ' ').trim(), interchanges }
}

// Route ids sort naturally: 1, 2, ... 10, ... 499, then lettered routes.
export function compareRouteIds(a, b) {
  const pa = /^(\D*)(\d*)(.*)$/.exec(a)
  const pb = /^(\D*)(\d*)(.*)$/.exec(b)
  if (pa[1] !== pb[1]) {
    if (!pa[1]) return -1
    if (!pb[1]) return 1
    return pa[1].localeCompare(pb[1])
  }
  const na = Number(pa[2] || 0)
  const nb = Number(pb[2] || 0)
  if (na !== nb) return na - nb
  return pa[3].localeCompare(pb[3])
}

export function buildIndex(csvText) {
  const routes = new Map()
  for (const row of parseCsv(csvText)) {
    if (row.Virtual_Bus_Stop === '1') continue
    const route = row.Route?.toUpperCase()
    const run = Number(row.Run)
    if (!route || !(run === 1 || run === 2)) continue

    if (!routes.has(route)) routes.set(route, { id: route, runs: { 1: [], 2: [] } })
    const { name, interchanges } = cleanStopName(row.Stop_Name)
    const coords = osgbToWgs84(row.Location_Easting, row.Location_Northing)
    routes.get(route).runs[run].push({
      seq: Number(row.Sequence),
      code: row.Bus_Stop_Code || null,
      lbsl: row.Stop_Code_LBSL || null,
      atco: row.Naptan_Atco || null,
      name,
      interchanges,
      lat: coords?.lat ?? null,
      lon: coords?.lon ?? null,
      heading: row.Heading ? Number(row.Heading) : null,
    })
  }

  for (const route of routes.values()) {
    for (const run of [1, 2]) route.runs[run].sort((a, b) => a.seq - b.seq)
  }
  return routes
}

let state = { routes: null, loadedAt: 0, source: null }
let loading = null

async function readDiskCopy() {
  try {
    const [text, info] = await Promise.all([readFile(CACHE_FILE, 'utf8'), stat(CACHE_FILE)])
    return { text, mtime: info.mtimeMs }
  } catch {
    return null
  }
}

async function download() {
  const text = await fetchUpstream('iBus static data', SEQUENCES_URL, { as: 'text', timeoutMs: 60000 })
  if (!text.startsWith('﻿Route') && !text.startsWith('Route')) {
    throw new UpstreamError('iBus static data', 'iBus static data returned an unexpected file')
  }
  try {
    await mkdir(CACHE_DIR, { recursive: true })
    await writeFile(CACHE_FILE, text)
  } catch (err) {
    console.warn(`[ibus] could not write disk cache: ${err.message}`)
  }
  return text
}

async function load() {
  const disk = await readDiskCopy()
  const fresh = disk && Date.now() - disk.mtime < REFRESH_MS
  let text = fresh ? disk.text : null
  let source = 'disk'

  if (!text) {
    try {
      text = await download()
      source = 'download'
    } catch (err) {
      if (!disk) throw err
      console.warn(`[ibus] ${err.message}; using cached copy from ${new Date(disk.mtime).toISOString()}`)
      text = disk.text
    }
  }

  const routes = buildIndex(text)
  state = { routes, loadedAt: Date.now(), source }
  console.log(`[ibus] loaded ${routes.size} routes (${source})`)
  return routes
}

export async function getIbusRoutes() {
  const stale = state.routes && Date.now() - state.loadedAt > REFRESH_MS
  if (state.routes && !stale) return state.routes
  if (!loading) {
    loading = load().finally(() => {
      loading = null
    })
  }
  // While refreshing in the background, keep serving the current index.
  if (state.routes) return state.routes
  return loading
}

export async function getRouteSequence(routeId) {
  const routes = await getIbusRoutes()
  return routes.get(routeId.toUpperCase()) ?? null
}

export async function listRoutes() {
  const routes = await getIbusRoutes()
  return [...routes.values()]
    .map((r) => {
      const out = r.runs[1].length ? r.runs[1] : r.runs[2]
      return {
        id: r.id,
        from: out[0]?.name ?? '',
        to: out[out.length - 1]?.name ?? '',
        night: /^N\d/.test(r.id),
      }
    })
    .sort((a, b) => compareRouteIds(a.id, b.id))
}

export function ibusStatus() {
  return { loaded: Boolean(state.routes), routes: state.routes?.size ?? 0, loadedAt: state.loadedAt || null }
}

// Routes that call at a stop whose name contains a word starting with `q`,
// e.g. "hamp" finds every route through Hampstead.
export async function searchRoutesByPlace(q, limit = 12) {
  const routes = await getIbusRoutes()
  const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const re = new RegExp(`(^|[\\s/(-])${escaped}`, 'i')
  const results = []
  for (const route of routes.values()) {
    const stops = [...route.runs[1], ...route.runs[2]]
    const match = stops.find((s) => re.test(s.name))
    if (!match) continue
    const out = route.runs[1].length ? route.runs[1] : route.runs[2]
    results.push({
      id: route.id,
      from: out[0]?.name ?? '',
      to: out.at(-1)?.name ?? '',
      night: /^N\d/.test(route.id),
      via: match.name,
    })
  }
  return results.sort((a, b) => compareRouteIds(a.id, b.id)).slice(0, limit)
}
