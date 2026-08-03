import 'dotenv/config'
import express from 'express'
import cors from 'cors'
import { tflFetch, TflError } from './tflClient.js'
import { bustimesFetch, BustimesError } from './bustimesClient.js'

const app = express()
const PORT = process.env.PORT || 3001

app.use(cors())

function handleTflError(res, err) {
  if (err instanceof TflError) {
    res.status(err.status || 502).json({ error: err.message })
    return
  }
  console.error(err)
  res.status(500).json({ error: 'Unexpected server error' })
}

function handleBustimesError(res, err) {
  if (err instanceof BustimesError) {
    res.status(err.status || 502).json({ error: err.message })
    return
  }
  console.error(err)
  res.status(500).json({ error: 'Unexpected server error' })
}

// Route metadata: origin/destination, section names, disruptions.
app.get('/api/line/:lineId/info', async (req, res) => {
  const { lineId } = req.params
  try {
    const data = await tflFetch(`/Line/${encodeURIComponent(lineId)}/Route`, { ttlMs: 60 * 60 * 1000 })
    res.json(data)
  } catch (err) {
    handleTflError(res, err)
  }
})

// Ordered stop sequence + route geometry for a direction (inbound/outbound/all).
app.get('/api/line/:lineId/sequence', async (req, res) => {
  const { lineId } = req.params
  const direction = req.query.direction || 'all'
  try {
    const data = await tflFetch(
      `/Line/${encodeURIComponent(lineId)}/Route/Sequence/${encodeURIComponent(direction)}`,
      { ttlMs: 60 * 60 * 1000 },
    )
    res.json(data)
  } catch (err) {
    handleTflError(res, err)
  }
})

// Live vehicle predictions — no caching, this is the real-time feed.
app.get('/api/line/:lineId/arrivals', async (req, res) => {
  const { lineId } = req.params
  try {
    const data = await tflFetch(`/Line/${encodeURIComponent(lineId)}/Arrivals`, { ttlMs: 8000 })
    res.json(data)
  } catch (err) {
    handleTflError(res, err)
  }
})

// bustimes.org service search — used to resolve a line number to a bustimes
// service id. bustimes.org sends no CORS headers, so this has to be proxied
// the same way as the TfL endpoints above.
app.get('/api/bustimes/services', async (req, res) => {
  const search = req.query.search
  if (!search) {
    res.status(400).json({ error: 'search query parameter is required' })
    return
  }
  try {
    const data = await bustimesFetch(`/api/services/?search=${encodeURIComponent(search)}`, { ttlMs: 60 * 60 * 1000 })
    res.json(data)
  } catch (err) {
    handleBustimesError(res, err)
  }
})

// Live GPS positions for a bustimes service — real-time, no caching.
app.get('/api/bustimes/vehicles', async (req, res) => {
  const service = req.query.service
  if (!service) {
    res.status(400).json({ error: 'service query parameter is required' })
    return
  }
  try {
    const data = await bustimesFetch(`/vehicles.json?service=${encodeURIComponent(service)}`)
    res.json(data)
  } catch (err) {
    handleBustimesError(res, err)
  }
})

// Fetch bustimes service page HTML for timetable scraping
app.get('/api/bustimes/service-page', async (req, res) => {
  const slug = req.query.slug
  if (!slug) {
    res.status(400).json({ error: 'slug query parameter is required' })
    return
  }
  try {
    const BUSTIMES_BASE = 'https://bustimes.org'
    const response = await fetch(BUSTIMES_BASE + '/services/' + encodeURIComponent(slug), {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.5',
        'Referer': BUSTIMES_BASE,
      }
    })
    if (!response.ok) {
      res.status(response.status).json({ error: `Failed to fetch service page: ${response.status}` })
      return
    }
    const html = await response.text()
    res.send(html)
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Unexpected server error' })
  }
})

// Live arrivals for a specific stop — real-time, no caching.
app.get('/api/stop/:stopId/arrivals', async (req, res) => {
  const { stopId } = req.params
  try {
    const data = await tflFetch(`/StopPoint/${encodeURIComponent(stopId)}/Arrivals`, { ttlMs: 8000 })
    res.json(data)
  } catch (err) {
    handleTflError(res, err)
  }
})

app.get('/api/health', (req, res) => res.json({ ok: true }))

const HOST = process.env.HOST || 'localhost'
app.listen(PORT, () => {
  console.log(`TfL proxy server listening on http://${HOST}:${PORT}`)
})
