import { ExternalLink } from 'lucide-react'
import { Dialog } from './controls'
import { useApp } from './context'
import { format, repo } from './model'

const sources = [
  ['Hourly bus ridership', 'gxb3-akrn'],
  ['Stop ridership estimates', 'fvdm-uavx'],
  ['Bus speeds', 'cudb-vcni'],
  ['Route segment speeds', 'kufs-yh3x'],
  ['Wait assessment', 'v4z4-2h6n'],
  ['Service delivered', '6qwi-vjde'],
  ['Customer journey metrics', '8mkn-d32t'],
  ['Static bus timetables and shapes', 'https://www.mta.info/developers'],
  ['Neighborhood Tabulation Areas', 'https://data.cityofnewyork.us/d/9nt8-h7nd'],
  ['NYC borough boundaries', 'https://data.cityofnewyork.us/d/gthc-hcne'],
]
export function Guide({ close }: { close: () => void }) {
  const {
    index: { meta, routes },
  } = useApp()
  return (
    <Dialog close={close} label="Data guide" className="guide">
      <div className="dialog-body">
        <p>
          NYC Bus Explorer is an independent project by Andy Wu built with public MTA data. It covers{' '}
          {routes.length} routes across all five boroughs. For trips today, check{' '}
          <a href="https://bustime.mta.info/" target="_blank" rel="noreferrer">
            MTA Bus Time
          </a>
          .
        </p>
        <div className="guide-summary">
          <div>
            <b>{routes.length}</b>scheduled routes
          </div>
          <div>
            <b>{format(meta.stops)}</b>stop IDs
          </div>
          <div>
            <b>{format(meta.inputRows / 1e6, 1)}M</b>fare records
          </div>
        </div>
        <h3>What period am I looking at?</h3>
        <p>
          December 2025 through November 2026, downloaded December 19, 2026. The date selector changes
          the observed months. Choose a single date under Daily detail for a 24-hour breakdown. All times
          are local to New York. This is a historical snapshot.
        </p>
        <h3>Where does each number come from?</h3>
        <p>
          <b>Boardings.</b> Hourly OMNY and MetroCard entries include transfers. They exclude cash and
          other untapped rides. A person may board more than once. MTA can revise figures and impute
          missing transactions. Each clock hour is averaged over all matching calendar dates, including
          zeroes and holidays. A tie shows the earliest hour.
        </p>
        <p>
          <b>Service.</b> Average speed uses total mileage and operating time. Wait assessment measures
          gaps between buses against the schedule. The allowance is three minutes during peak hours and
          five minutes at other times. Peak service delivered compares actual and scheduled buses at the
          peak load point. Extra trips can bring it above 100%.
        </p>
        <p>
          <b>Segment speeds.</b> We match ordered pairs of major stops to the displayed path and divide
          trip-weighted miles by trip-weighted hours. The geometry shows the scheduled path between those
          stops. Where patterns overlap, we choose non-overlapping segments covering the most stop links
          and then favor larger trip samples. Missing matches are gray. School-only service is excluded.
        </p>
        <p>
          <b>Journey performance.</b> Customer-weighted estimates measure trips within five minutes of
          scheduled duration. The MTA reports these figures without a weekday or weekend split. Service
          metrics use available observations and may group low-volume variants.
        </p>
        <p>
          <b>Stops.</b> Automatic passenger counters provide a separate estimate. Stop totals sum
          available observations in the chosen direction, including all trip patterns. Coverage varies
          and missing estimates appear as dashes. These estimates and fare totals measure different
          things.
        </p>
        <p>
          <b>Schedules.</b> Maps and timetables use six static MTA feeds for November 17, 21 and 22,
          2026. Routes with at least one trip on these dates are included. The map starts with the most
          frequent trip pattern in one direction. Network mode draws the main patterns. Departures
          include trips with a scheduled pickup and another stop ahead in that direction. Times are
          rounded down to the minute.
        </p>
        <h3>Special cases</h3>
        <p>
          The MTA documents shared Q52-SBS and Q53-SBS ridership. Both show combined counts. Q70-SBS is
          free, so fare metrics are unavailable. All three are excluded from boarding and transfer
          rankings. Neighborhood search includes NYC Planning statistical areas containing a stop. The
          route borough is the one assigned in the speed data, even if the bus crosses a borough
          boundary.
        </p>
        <h3>Explore the sources</h3>
        <div className="source-list">
          {sources.map(([title, url]) => (
            <a
              key={url}
              target="_blank"
              rel="noreferrer"
              href={url.startsWith('http') ? url : 'https://data.ny.gov/d/' + url}
            >
              {title}
              <ExternalLink size={14} />
            </a>
          ))}
        </div>
        <p>
          Street map by{' '}
          <a href="https://openfreemap.org/" target="_blank" rel="noreferrer">
            OpenFreeMap
          </a>{' '}
          using{' '}
          <a href="https://openmaptiles.org/" target="_blank" rel="noreferrer">
            OpenMapTiles
          </a>{' '}
          and{' '}
          <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">
            © OpenStreetMap contributors
          </a>
          . Local shoreline from NYC Planning. No affiliation with or endorsement by the MTA.
        </p>
        <a className="btn primary" target="_blank" rel="noreferrer" href={repo}>
          Source code on GitHub <ExternalLink size={16} />
        </a>
      </div>
    </Dialog>
  )
}
