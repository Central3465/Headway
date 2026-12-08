// TfL Unified API: only used for service status / disruption messages now.
// Live positions come from Countdown and stop sequences from iBus static data.

import { fetchUpstream } from '../lib/http.js'

const BASE = 'https://api.tfl.gov.uk'

function withKeys(url) {
  if (process.env.TFL_APP_ID) url.searchParams.set('app_id', process.env.TFL_APP_ID)
  if (process.env.TFL_APP_KEY) url.searchParams.set('app_key', process.env.TFL_APP_KEY)
  return url
}

export async function fetchLineStatus(lineId) {
  const url = withKeys(new URL(`${BASE}/Line/${encodeURIComponent(lineId.toLowerCase())}/Status`))
  const data = await fetchUpstream('TfL Unified API', url)
  const statuses = (Array.isArray(data) ? data : []).flatMap((line) => line.lineStatuses ?? [])
  return statuses
    .filter((s) => s.statusSeverity !== 10 && (s.reason || s.statusSeverityDescription))
    .map((s) => ({
      severity: s.statusSeverityDescription ?? 'Disruption',
      description: (s.reason || s.disruption?.description || '').trim(),
    }))
}
