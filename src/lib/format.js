export function formatMinutes(seconds, { signed = false } = {}) {
  if (seconds == null || Number.isNaN(seconds)) return '–'
  const m = Math.round(seconds / 60)
  if (signed && m > 0) return `+${m}m`
  return `${m}m`
}

// "6m 40s" for headways, where the seconds matter.
export function formatDuration(seconds) {
  if (seconds == null || Number.isNaN(seconds)) return '–'
  const s = Math.max(0, Math.round(seconds))
  if (s < 60) return `${s}s`
  const m = Math.floor(s / 60)
  const r = s % 60
  if (m >= 60) return `${Math.floor(m / 60)}h ${m % 60}m`
  return r ? `${m}m ${String(r).padStart(2, '0')}s` : `${m}m`
}

export function formatEta(seconds) {
  if (seconds == null) return '–'
  if (seconds < 30) return 'Due'
  return `${Math.round(seconds / 60)} min`
}

export function formatAgo(ms) {
  if (ms == null) return ''
  const s = Math.max(0, Math.round(ms / 1000))
  if (s < 5) return 'just now'
  if (s < 60) return `${s}s ago`
  const m = Math.floor(s / 60)
  return m < 60 ? `${m}m ago` : `${Math.floor(m / 60)}h ago`
}

export function formatDelay(seconds) {
  if (seconds == null) return '–'
  const m = Math.round(Math.abs(seconds) / 60)
  if (m === 0) return 'On time'
  return seconds > 0 ? `${m} min late` : `${m} min early`
}

export function formatClock(ms) {
  return new Date(ms).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
}
