import './HelpPanel.css'

export default function HelpPanel() {
  return (
    <div className="help">
      <section>
        <h3>How to use this</h3>
        <p>
          Enter up to three London bus route numbers (e.g. <code>269</code>, <code>B14</code>) in the
          Routes tab and click <strong>Update Diagrams</strong>. Each route is drawn as a horizontal line
          of stops, with every currently tracked bus placed along it based on its next-stop prediction.
        </p>
      </section>

      <section>
        <h3>Reading the diagram</h3>
        <ul>
          <li>
            <span className="help__swatch help__swatch--normal" /> On headway - Bus running on schedule; good spacing
          </li>
          <li>
            <span className="help__swatch help__swatch--gap" /> Large gap - Bus running ahead of schedule; large empty gaps spacing
          </li>
          <li>
            <span className="help__swatch help__swatch--bunching" /> Bunching - Bus running behind schedule; is colliding with another bus; bunched spacing
          </li>
          <li>
            <span className="help__swatch help__swatch--unknown" /> Live position: Bus running untracked by TfL; using secondary data source (bustimes.org)
          </li>
        </ul>
      </section>

      <section>
        <h3>How positions are estimated</h3>
        <p>
          TfL's live Arrivals feed reports predicted arrival times per stop, not GPS coordinates, so a
          bus's on-line position is interpolated between its previous and next stop using the "average
          seconds between stops" setting in Options. Headway status compares each bus's normalized
          arrival time to the bus ahead of it on the same direction — it's an estimate, not an official
          TfL metric.
        </p>
      </section>

      <section>
        <h3>Credits</h3>
        <p>
          Live route, sequence and arrivals data from the{' '}
          <a href="https://api.tfl.gov.uk" target="_blank" rel="noreferrer">
            TfL Unified API
          </a>
          . Contains OS data © Crown copyright and database rights, and Geomni UK Map data © and database
          rights. Developed by Hanlin Bai.
        </p>
      </section>
    </div>
  )
}
