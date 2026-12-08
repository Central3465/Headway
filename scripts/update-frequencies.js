// Regenerates route_frequency.json: a daytime (07:00-19:00) median headway in
// minutes for every route in the iBus static data, from bustimes.org
// timetables. The live server only uses this as a fallback when it can't
// fetch today's timetable for a route.
//
//   node scripts/update-frequencies.js           # only routes missing from the file
//   node scripts/update-frequencies.js --all     # refresh everything

import { readFileSync, writeFileSync } from 'node:fs'
import { listRoutes } from '../server/sources/ibus.js'
import { findLondonService, fetchTimetable } from '../server/sources/bustimes.js'
import { median } from '../server/live/fuse.js'
import { londonNow } from '../server/lib/londonTime.js'

const FILE = new URL('../route_frequency.json', import.meta.url)
const DELAY_MS = 1500
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

function daytimeHeadway(times) {
  const mins = times.map((t) => {
    const [h, m] = t.split(':').map(Number)
    return h * 60 + m
  })
  const day = mins.filter((m) => m >= 7 * 60 && m <= 19 * 60)
  const gaps = day.slice(1).map((m, i) => m - day[i]).filter((g) => g > 0 && g <= 120)
  const value = median(gaps)
  return value ? Math.round(value) : null
}

const all = process.argv.includes('--all')
let data = {}
try {
  data = JSON.parse(readFileSync(FILE, 'utf8'))
} catch {
  data = {}
}

const { date } = londonNow()
const routes = (await listRoutes()).filter((r) => all || data[r.id] == null)
console.log(`Updating ${routes.length} routes using timetables for ${date}`)

for (const [i, route] of routes.entries()) {
  try {
    const service = await findLondonService(route.id)
    if (!service) {
      console.log(`${route.id}: no bustimes.org service`)
      continue
    }
    const tables = await fetchTimetable(service.slug, date)
    const headway = tables.length ? daytimeHeadway(tables[0].times) : null
    if (headway) {
      data[route.id] = headway
      writeFileSync(FILE, JSON.stringify(data, null, 2) + '\n')
      console.log(`${route.id}: ${headway} min (${i + 1}/${routes.length})`)
    } else {
      console.log(`${route.id}: no daytime timetable`)
    }
  } catch (err) {
    console.log(`${route.id}: ${err.message}`)
  }
  await sleep(DELAY_MS)
}
