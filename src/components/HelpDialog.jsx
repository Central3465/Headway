import Dialog from './Dialog'
import './HelpDialog.css'

export default function HelpDialog({ open, onClose }) {
  return (
    <Dialog open={open} onClose={onClose} title="How Headway works" wide>
      <div className="help">
        <section>
          <h3>Reading the diagram</h3>
          <p>
            Each route is drawn as two tracks: the top track runs left to right, the bottom track is the return direction running right to left.
            Stops on the two tracks are lined up by location, so buses passing each other on the same street sit above one another. Click any
            stop name for live arrivals in both directions, or any bus for its details.
          </p>
          <ul className="help__legend">
            <li>
              <span className="pill tone-ok">
                <span className="status-dot" />
                On headway
              </span>
              Gap to the bus in front is close to the target headway.
            </li>
            <li>
              <span className="pill tone-bunched">
                <span className="status-dot" />
                Bunched
              </span>
              Too close to the bus in front, usually because that bus is running late and picking up everyone.
            </li>
            <li>
              <span className="pill tone-gap">
                <span className="status-dot" />
                Large gap
              </span>
              Much further behind the bus in front than it should be: passengers are waiting longer.
            </li>
            <li>
              <span className="pill tone-lead">
                <span className="status-dot" />
                Lead / at stand
              </span>
              Front-running bus (nothing ahead to measure against) or waiting at the start of the route.
            </li>
            <li>
              <span className="pill tone-gps">
                <span className="status-dot" />
                GPS only
              </span>
              Seen by bustimes.org but not in TfL Countdown, for example between trips. Its gap is estimated from position.
            </li>
          </ul>
          <p>
            The label above each bus shows the gap to the bus in front (<strong>↑</strong>) and behind (<strong>↓</strong>), in minutes. A
            dashed ghost marker shows where a bunched or gapped bus would ideally be.
          </p>
        </section>

        <section>
          <h3>Where the numbers come from</h3>
          <dl className="help__sources">
            <dt>iBus static data</dt>
            <dd>TfL’s published stop sequence for every route and direction, refreshed daily. Draws the tracks and stops.</dd>
            <dt>TfL Countdown</dt>
            <dd>
              Live predictions for every bus at every stop ahead of it. Headways are measured as the difference between two consecutive buses’
              predicted arrival times at the same stop, so they reflect traffic rather than straight-line distance.
            </dd>
            <dt>bustimes.org</dt>
            <dd>
              GPS positions (to place buses precisely between stops), fleet numbers, vehicle types, delay against timetable, and today’s timetable,
              which gives the target headway for the current time of day.
            </dd>
            <dt>TfL Unified API</dt>
            <dd>Service status and disruption messages.</dd>
          </dl>
          <p className="help__note">
            Headway status is an estimate for interest and analysis. It isn’t an official TfL performance metric.
          </p>
        </section>

        <section>
          <h3>Tips</h3>
          <ul>
            <li>
              Press <kbd>/</kbd> to jump to the route search. You can search by number or by place name.
            </li>
            <li>The address bar keeps your routes, so you can bookmark or share a set of routes.</li>
            <li>Star a route to pin it to your favourites for one-click access.</li>
          </ul>
        </section>

        <section className="help__credits">
          <p>
            Powered by TfL Open Data. Contains OS data © Crown copyright and database rights. Vehicle data from{' '}
            <a href="https://bustimes.org" target="_blank" rel="noreferrer">
              bustimes.org
            </a>
            .
          </p>
          <p>Developed by BSIndex.</p>
        </section>
      </div>
    </Dialog>
  )
}
