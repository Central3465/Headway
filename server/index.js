import 'dotenv/config'
import { existsSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import express from 'express'
import cors from 'cors'
import { getIbusRoutes, ibusStatus, listRoutes, searchRoutesByPlace } from './sources/ibus.js'
import { getLive, getStopArrivals } from './live/lineService.js'

const app = express()
const PORT = Number(process.env.PORT) || 3001
const HOST = process.env.HOST || 'localhost'
const DIST = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist')

app.disable('x-powered-by')
app.use(cors())

const LINE_ID = /^[A-Z0-9]{1,6}$/
const STOP_CODE = /^\d{4,6}$/

function sendError(res, err) {
  const status = err.status && err.status >= 400 ? err.status : 500
  if (status >= 500) console.error(`[api] ${err.message}`)
  res.status(status).json({ error: status === 500 ? 'Unexpected server error' : err.message })
}

// Every route in the iBus static data, for search/autocomplete.
app.get('/api/routes', async (req, res) => {
  try {
    res.set('Cache-Control', 'public, max-age=3600')
    res.json(await listRoutes())
  } catch (err) {
    sendError(res, err)
  }
})

// Routes serving a place, by stop name.
app.get('/api/search', async (req, res) => {
  const q = String(req.query.q ?? '').trim()
  if (q.length < 3 || q.length > 60) return res.json([])
  try {
    res.set('Cache-Control', 'public, max-age=3600')
    res.json(await searchRoutesByPlace(q))
  } catch (err) {
    sendError(res, err)
  }
})

// Fused live picture of one route: stops (iBus), buses (Countdown +
// bustimes.org GPS), measured and scheduled headways, and disruptions.
app.get('/api/line/:lineId/live', async (req, res) => {
  const lineId = String(req.params.lineId).toUpperCase()
  if (!LINE_ID.test(lineId)) return res.status(400).json({ error: 'Invalid route number' })
  try {
    const data = await getLive(lineId)
    if (!data) return res.status(404).json({ error: `Route ${lineId} isn't in TfL's iBus route data` })
    res.set('Cache-Control', 'no-store')
    res.json(data)
  } catch (err) {
    sendError(res, err)
  }
})

// Countdown arrivals at a stop, by its 5-digit public stop code.
app.get('/api/stop/:stopCode/arrivals', async (req, res) => {
  const { stopCode } = req.params
  if (!STOP_CODE.test(stopCode)) return res.status(400).json({ error: 'Invalid stop code' })
  try {
    res.set('Cache-Control', 'no-store')
    res.json(await getStopArrivals(stopCode))
  } catch (err) {
    sendError(res, err)
  }
})

app.get('/api/health', (req, res) => res.json({ ok: true, ibus: ibusStatus() }))

app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }))

// In production, serve the built frontend from the same server.
if (existsSync(DIST)) {
  app.use(express.static(DIST, { index: false, maxAge: '1h' }))
  app.get(/.*/, (req, res) => res.sendFile(path.join(DIST, 'index.html')))
}

app.listen(PORT, HOST, () => {
  console.log(`Headway API listening on http://${HOST}:${PORT}`)
  // Warm the iBus route index so the first request isn't slow.
  getIbusRoutes().catch((err) => console.error(`[ibus] initial load failed: ${err.message}`))
})
