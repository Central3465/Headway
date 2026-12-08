import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { searchPlaces } from '../api'
import { normalizeRouteId } from '../lib/settings'
import Icon from './Icon'
import './RouteSearch.css'

function rankById(route, q) {
  if (route.id === q) return 0
  if (route.id.startsWith(q)) return 1 + route.id.length / 100
  return Infinity
}

// Text that looks like a place name rather than a route number.
function isPlaceQuery(q) {
  return q.length >= 3 && !/^[a-z]{0,2}\d/i.test(q)
}

export default function RouteSearch({ routes, activeRoutes, onAdd, disabled, autoFocus }) {
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const [highlight, setHighlight] = useState(0)
  const inputRef = useRef(null)
  const listId = useId()

  const [places, setPlaces] = useState({ q: '', results: [] })
  const trimmed = query.trim()

  useEffect(() => {
    if (!isPlaceQuery(trimmed)) return undefined
    const controller = new AbortController()
    const id = setTimeout(() => {
      searchPlaces(trimmed, { signal: controller.signal })
        .then((results) => setPlaces({ q: trimmed, results }))
        .catch(() => {})
    }, 180)
    return () => {
      clearTimeout(id)
      controller.abort()
    }
  }, [trimmed])

  const suggestions = useMemo(() => {
    if (!trimmed) return []
    const upper = trimmed.toUpperCase()
    const byId = routes
      .map((r) => ({ r, score: rankById(r, upper) }))
      .filter((x) => x.score < Infinity)
      .sort((a, b) => a.score - b.score)
      .map((x) => x.r)
    const byPlace = isPlaceQuery(trimmed) && places.q === trimmed ? places.results : []
    const seen = new Set(byId.map((r) => r.id))
    return [...byId, ...byPlace.filter((r) => !seen.has(r.id))].slice(0, 8)
  }, [routes, trimmed, places])

  const submit = (id) => {
    const routeId = normalizeRouteId(id)
    if (!routeId) return
    onAdd(routeId)
    setQuery('')
    setOpen(false)
    setHighlight(0)
    inputRef.current?.focus()
  }

  const onKeyDown = (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setOpen(true)
      setHighlight((h) => Math.min(h + 1, suggestions.length - 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setHighlight((h) => Math.max(h - 1, 0))
    } else if (e.key === 'Enter') {
      e.preventDefault()
      const exact = normalizeRouteId(query)
      const pick = suggestions[highlight]
      if (pick && open) submit(pick.id)
      else if (exact) submit(exact)
    } else if (e.key === 'Escape') {
      setOpen(false)
    }
  }

  const showList = open && suggestions.length > 0

  return (
    <div className="search">
      <Icon name="search" className="search__icon" />
      <input
        ref={inputRef}
        className="search__input"
        type="search"
        inputMode="search"
        autoComplete="off"
        spellCheck="false"
        autoFocus={autoFocus}
        placeholder={disabled ? 'Route limit reached: remove one to add another' : 'Add a route by number, or search a place like “Brixton”'}
        disabled={disabled}
        value={query}
        role="combobox"
        aria-label="Add a bus route"
        aria-expanded={showList}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={showList ? `${listId}-${highlight}` : undefined}
        onChange={(e) => {
          setQuery(e.target.value)
          setOpen(true)
          setHighlight(0)
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 120)}
        onKeyDown={onKeyDown}
      />
      <kbd className="search__kbd">/</kbd>
      {showList && (
        <ul className="search__list" id={listId} role="listbox">
          {suggestions.map((r, i) => {
            const active = activeRoutes.includes(r.id)
            return (
              <li
                key={r.id}
                id={`${listId}-${i}`}
                role="option"
                aria-selected={i === highlight}
                className={`search__option${i === highlight ? ' is-highlighted' : ''}`}
                onMouseDown={(e) => {
                  e.preventDefault()
                  submit(r.id)
                }}
                onMouseEnter={() => setHighlight(i)}
              >
                <span className={`route-badge route-badge--sm${r.night ? ' route-badge--night' : ''}`}>{r.id}</span>
                <span className="search__ends">
                  {r.from} <span aria-hidden="true">↔</span> {r.to}
                  {r.via && <small>via {r.via}</small>}
                </span>
                {active && <span className="search__tag">Showing</span>}
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
