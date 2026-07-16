export default function RoutesInputPanel({ routeNumbers, onRouteNumberChange, onClearRoute, onUpdate, onClearAll }) {
  return (
    <div className="controls__panel">
      <div className="controls__inputs">
        {routeNumbers.map((value, i) => (
          <div className="controls__input-wrap" key={i}>
            <input
              type="text"
              className="controls__input"
              placeholder={`Route ${i + 1}`}
              value={value}
              maxLength={4}
              onChange={(e) => onRouteNumberChange(i, e.target.value.toUpperCase())}
              onKeyDown={(e) => {
                if (e.key === 'Enter') onUpdate()
              }}
            />
            {value && (
              <button
                type="button"
                className="controls__input-clear"
                aria-label={`Clear route ${i + 1}`}
                onClick={() => onClearRoute(i)}
              >
                ×
              </button>
            )}
          </div>
        ))}
      </div>
      <div className="controls__actions">
        <button type="button" className="btn btn--primary" onClick={onUpdate}>
          Update Diagrams
        </button>
        <button type="button" className="btn btn--danger" onClick={onClearAll}>
          Clear All
        </button>
      </div>
    </div>
  )
}
