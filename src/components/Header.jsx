import { useEffect, useState } from 'react'
import './Header.css'

const DATE_FORMAT = new Intl.DateTimeFormat('en-GB', {
  weekday: 'short',
  day: '2-digit',
  month: 'short',
  year: 'numeric',
})

function formatTime(date) {
  return date.toLocaleTimeString('en-GB', { hour12: false })
}

export default function Header() {
  const [now, setNow] = useState(() => new Date())

  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000)
    return () => clearInterval(id)
  }, [])

  return (
    <header className="app-header">
      <div className="app-header__brand">
        <svg className="app-header__icon" viewBox="0 0 24 24" aria-hidden="true">
          <path
            fill="currentColor"
            d="M4 16c0 .88.39 1.67 1 2.22V20a1 1 0 0 0 1 1h1a1 1 0 0 0 1-1v-1h8v1a1 1 0 0 0 1 1h1a1 1 0 0 0 1-1v-1.78c.61-.55 1-1.34 1-2.22V6c0-3.5-3.58-4-8-4s-8 .5-8 4zm3.5 1a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3m9 0a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3M18 11H6V6h12z"
          />
        </svg>
        <h1>London Bus Headway Monitor</h1>
      </div>
      <div className="app-header__meta">
        <p>
          Developed by <span className="app-header__author">Hanlin Bai</span>
        </p>
        <p className="app-header__clock">
          {DATE_FORMAT.format(now)} {formatTime(now)}
        </p>
      </div>
    </header>
  )
}
