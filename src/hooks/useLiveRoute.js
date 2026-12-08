import { useCallback, useEffect, useRef, useState } from 'react'
import { fetchLive } from '../api'

// Polls the fused live endpoint for one route. Keeps the last good data on
// a failed refresh, pauses while the tab is hidden, and refreshes as soon as
// the tab becomes visible again if the data has gone stale.
export function useLiveRoute(lineId, { refreshMs, autoRefresh }) {
  const [state, setState] = useState({ data: null, error: null, loading: true, fetchedAt: null })
  const controllerRef = useRef(null)
  const fetchedAtRef = useRef(0)

  const load = useCallback(async () => {
    controllerRef.current?.abort()
    const controller = new AbortController()
    controllerRef.current = controller
    setState((s) => ({ ...s, loading: true }))
    try {
      const data = await fetchLive(lineId, { signal: controller.signal })
      fetchedAtRef.current = Date.now()
      setState({ data, error: null, loading: false, fetchedAt: fetchedAtRef.current })
    } catch (err) {
      if (err.name === 'AbortError') return
      setState((s) => ({ ...s, error: err, loading: false }))
    }
  }, [lineId])

  useEffect(() => {
    load()
    return () => controllerRef.current?.abort()
  }, [load])

  useEffect(() => {
    if (!autoRefresh) return undefined
    const tick = () => {
      if (!document.hidden) load()
    }
    const id = setInterval(tick, refreshMs)
    const onVisible = () => {
      if (!document.hidden && Date.now() - fetchedAtRef.current > refreshMs) load()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      clearInterval(id)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [autoRefresh, refreshMs, load])

  return { ...state, reload: load }
}
