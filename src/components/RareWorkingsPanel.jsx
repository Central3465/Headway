import { useEffect, useRef, useState } from 'react'
import './RareWorkingsPanel.css'

const CACHE_DURATION_MS = 2 * 60 * 1000

export default function RareWorkingsPanel({ isOpen, onClose }) {
  const [workings, setWorkings] = useState([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)
  const cacheRef = useRef({ data: null, timestamp: null })

  useEffect(() => {
    if (!isOpen) return

    const fetchRareWorkings = async () => {
      const now = Date.now()
      const cached = cacheRef.current

      if (cached.data && cached.timestamp && now - cached.timestamp < CACHE_DURATION_MS) {
        setWorkings(cached.data)
        return
      }

      setLoading(true)
      setError(null)
      try {
        const response = await fetch('https://www.travelut.app/api/rare-workings/live?')
        if (!response.ok) throw new Error(`API error: ${response.status}`)
        const result = await response.json()

        const filtered = result.data.filter(vehicle =>
          vehicle.confidence >= 0.20 && vehicle.confidence <= 0.99
        )

        cacheRef.current = { data: filtered, timestamp: now }
        setWorkings(filtered)
      } catch (err) {
        setError(err.message)
      } finally {
        setLoading(false)
      }
    }

    fetchRareWorkings()
  }, [isOpen])

  if (!isOpen) return null

  return (
    <div className="rare-workings-overlay">
      <div className="rare-workings-modal">
        <div className="rare-workings-header">
          <h2>⚡ Rare Workings</h2>
          <button className="close-btn" onClick={onClose}>✕</button>
        </div>

        <div className="rare-workings-content">
          {loading && <p className="status">Loading rare workings...</p>}
          {error && <p className="status error">Error: {error}</p>}

          {!loading && !error && workings.length === 0 && (
            <p className="status">No rare workings found</p>
          )}

          {!loading && !error && workings.length > 0 && (
            <div className="workings-list">
              {workings.map((vehicle) => (
                <div key={vehicle.id} className="working-card">
                  <div className="working-header">
                    <span className="registration">{vehicle.registration}</span>
                    <span className={`confidence confidence-${Math.round(vehicle.confidence * 100)}`}>
                      {(vehicle.confidence * 100).toFixed(1)}%
                    </span>
                  </div>

                  <div className="working-details">
                    <p><strong>Fleet:</strong> {vehicle.fleetNumber}</p>
                    <p><strong>Route:</strong> {vehicle.routeName}</p>
                    <p><strong>Destination:</strong> {vehicle.destination}</p>
                    <p><strong>Vehicle Type:</strong> {vehicle.vehicleType}</p>
                    <p><strong>Operator:</strong> {vehicle.operator}</p>
                  </div>

                  <div className="working-meta">
                    <span>Sightings: {vehicle.sightingsCount}</span>
                    <span>Frequency: {vehicle.historicalFrequencyOnRoute}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
