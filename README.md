# Headway London

A live headway monitor for London buses. Pick a route and see every bus on it, the gap between each one and the bus in front, and whether the route is bunching or leaving big gaps, measured against today's timetable for the current time of day.

> [!NOTE]
> Headway is back in active development (v2). The old hosted instance (headway-wheat.vercel.app) is not running; run it locally or deploy your own. Please don't use it for financial gain.

## Features

- **Two-track route diagram.** Both directions are drawn on one diagram, with the return direction lined up geographically so buses passing each other on the same street sit above one another. Buses glide to their new positions on each refresh.
- **Measured headways.** Gaps come from TfL Countdown's predicted arrival times of consecutive buses at the same stop, not from straight-line distance or a fixed "seconds per stop" guess.
- **Time-of-day targets.** Each direction is compared with the timetabled headway around now (from bustimes.org), so a 12-minute evening service isn't flagged against a 6-minute peak.
- **Bunching and gap detection.** Adjustable thresholds, a per-direction "regular" score, and ghost markers showing where a bunched or gapped bus would ideally be.
- **Bus and stop details.** Click a bus for fleet number, vehicle type, next stop, ETA, gaps, delay against timetable and its last GPS fix. Click a stop for live arrivals in both directions.
- **List view** as well as the diagram, for small screens or quick scanning.
- **Route search by number or place.** "brixton" finds every route through Brixton.
- **Disruption alerts** from TfL's status feed.
- Up to 6 routes at once, favourites, shareable URLs (`?routes=24,73`), light and dark themes, keyboard shortcut (`/`), and polling that pauses while the tab is hidden.

## Data sources

| Source | Used for |
| --- | --- |
| [TfL iBus static data](https://bus.data.tfl.gov.uk/) (`bus-sequences.csv`) | Stop sequence for every route and direction. Downloaded once, cached on disk, refreshed daily. |
| [TfL Countdown](https://countdown.api.tfl.gov.uk/interfaces/ura/instant_V1) (URA instant API) | Live predictions for every bus at every stop ahead of it, with vehicle id, registration, direction and visit number. |
| [bustimes.org](https://bustimes.org/) | GPS position and progress between stops, fleet numbers, vehicle types, delay against timetable, and today's timetable (target headway). |
| [TfL Unified API](https://api.tfl.gov.uk/) | Service status and disruption messages. |

The server fuses these into one response per route (`server/live/fuse.js`):

1. iBus gives each direction's ordered stops (virtual stops removed, OS grid references converted to WGS84).
2. Countdown predictions are matched to stops by NaPTAN code (with the visit number for loop routes). Each bus's current trip is the direction with its soonest prediction, and its position between the previous and next stop comes from its ETA and the predicted time to the following stop.
3. bustimes.org vehicles are matched by registration. Fresh GPS refines the drawn position; buses only bustimes.org can see are added as "GPS only".
4. The gap between consecutive buses is the difference in their predicted arrival times at the first stop both are heading for.

## Getting started

Requires Node.js 20.10 or later.

```bash
npm install
```

```bash
npm run dev
```

This starts Vite on http://localhost:5173 and the API on http://localhost:3001. You can also run them separately with `npm run dev:web` and `npm run dev:server`. The first start downloads the iBus data (~6 MB) into `server/.cache/`.

No API keys are needed. Optionally, copy `.env.example` to `.env` and add TfL Unified API keys for higher rate limits on status messages.

> [!TIP]
> If your network uses an HTTPS proxy, Node's built-in `fetch` ignores it by default. On Node 22.21 or later, run the server with `NODE_USE_ENV_PROXY=1`.

### Production

```bash
npm run build
```

```bash
npm start
```

`npm start` serves the built frontend and the API from one Express server on `PORT` (default 3001). To host the frontend separately, set `VITE_API_BASE_URL` at build time.

### Other scripts

| Script | |
| --- | --- |
| `npm test` | Unit tests for the parsers, data fusion and diagram layout (Node's built-in test runner). |
| `npm run lint` | ESLint. |
| `npm run frequencies` | Rebuilds `route_frequency.json`, the fallback daytime headways used when a route's timetable can't be fetched. Add `-- --all` to refresh every route. |

## API

| Endpoint | |
| --- | --- |
| `GET /api/routes` | Every route in the iBus data with its end points. |
| `GET /api/search?q=brixton` | Routes calling at a stop matching a place name. |
| `GET /api/line/:id/live` | Fused live state of a route: stops, buses, gaps, scheduled and observed headways, disruptions, and per-source health. Cached for 10 seconds and shared between clients. |
| `GET /api/stop/:code/arrivals` | Countdown arrivals at a stop, by its 5-digit stop code. |
| `GET /api/health` | Server and iBus cache status. |

## Project structure

```
server/
  index.js            Express app and routes
  lib/                TTL cache, HTTP client, CSV parser, OS grid → WGS84
  sources/            iBus, Countdown, bustimes.org and TfL clients
  live/               Data fusion and per-route live service
  test/               Unit tests
src/
  components/         React UI (top bar, search, route card, diagram, list, inspector, dialogs)
  hooks/              Live polling and clock hooks
  lib/                Diagram layout, headway classification, settings, formatting
scripts/
  update-frequencies.js
```

## Credits

Powered by TfL Open Data. Contains OS data © Crown copyright and database rights. Vehicle and timetable data from [bustimes.org](https://bustimes.org/). Headway status is an estimate, not an official TfL performance metric.

Developed by BSIndex.
