# Data and methods

The historical observation window is December 1, 2025 through November 30, 2026, in New York local time. The extracts were collected December 19, 2026. Files under `public/data` preserve the results for this release.

## Sources

| Publisher and dataset | Grain and use |
| --- | --- |
| MTA [Hourly ridership](https://data.ny.gov/d/gxb3-akrn) | Local clock hour, route code, payment medium and fare class. Sum boardings and transfers separately. |
| MTA [Bus stop ridership estimates](https://data.ny.gov/d/fvdm-uavx) | Monthly estimates by route, direction, stop, hour and day of week from automatic passenger counters. |
| MTA [Bus speeds](https://data.ny.gov/d/cudb-vcni) | Miles and operating hours per route, month, day class and time band. Also supplies the route borough and service category. |
| MTA [Route segment speeds](https://data.ny.gov/d/kufs-yh3x) | GPS observations aggregated by month, day of week, hour, trip type and ordered pair of timepoints. |
| MTA [Wait assessment](https://data.ny.gov/d/v4z4-2h6n) | Intervals meeting the spacing standard and the corresponding denominator. |
| MTA [Service delivered](https://data.ny.gov/d/6qwi-vjde) | Actual and planned buses at peak load points. |
| MTA [Customer journey metrics](https://data.ny.gov/d/8mkn-d32t) | Passenger counts, excess travel and waiting minutes, and journey time performance by time band. |
| MTA [Static GTFS](https://www.mta.info/developers) | Five borough feeds plus MTA Bus Company. Routes, shapes, trips, stop times and calendar exceptions. |
| NYC Department of City Planning [borough boundaries](https://data.cityofnewyork.us/d/gthc-hcne) and [2020 Neighborhood Tabulation Areas](https://data.cityofnewyork.us/d/9nt8-h7nd) | Local land outline, map labels and search areas containing scheduled stops. Statistical areas approximate neighborhood names. |

The [source manifest](public/data/sources.json) contains SHA-256 hashes for the 147 cached inputs. Those include six GTFS archives, 53 weekly fare extracts, 70 batches of stop estimates, 12 monthly road-speed extracts, four performance tables and two geographic files. The last fare extract spans one day. The citywide SODA queries request aggregated data with explicit result limits and reject potentially truncated responses.

## From public records to routes

1. Apply both `calendar.txt` and `calendar_dates.txt` for Tuesday November 17, Saturday November 21 and Sunday November 22, 2026. Keep only routes with scheduled trips on these dates. A route listed in a GTFS directory without an active trip does not qualify.
2. Normalize Select Bus Service codes such as `M15+` to `M15-SBS` and Queens codes such as `Q06` to `Q6`. Preserve separate local and Select lines. Use the MTA's borough assignment even for routes crossing borough lines.
3. Reduce **102,492,000** fare rows to **3,942,000** route-hour rows across 450 raw codes. Keep the scheduled network and exclude the fare-free Q70-SBS from fare calculations. The MTA identifies Q52-SBS and Q53-SBS as a shared reporting group. Sum their two fare series once and display the corridor total on each route. Their stop estimates use a shared identifier. Their schedules and speeds remain separate.
4. The resulting **343 distinct fare series** comprise 342 individually comparable routes and one combined corridor. They account for **382,005,938 estimated boardings**. Only the 342 individual routes enter boarding and transfer rankings. This is a study population, so the total can differ from a published system total.
5. Materialize one hourly file per route and a compact monthly comparison table. The same summaries power rankings and detail screens. Each row preserves underlying weighted totals.
6. Match ordered timepoint pairs to the active trip pattern. Generate the geometry between the corresponding stops and compute the reporting-period speed. The default pattern is the most common path/headsign/stop sequence across the three reference dates in that direction.

## Metric definitions

- **Average boardings** use calendar days in the selection, including holidays and zero observations. A weekday here means Monday through Friday. A boarding is a fare entry, so repeat boardings by the same rider count separately. Transfers are already included. Cash, free entries, nonpayment and some misclassified taps are absent or imperfectly represented. The MTA may revise historical figures and impute lost transactions.
- **Peak hour** maximizes average boardings in the selected days. Ties go to the first clock hour. Hours use local time as published, including daylight-saving transitions. The hourly graph uses two separately normalized curves. The headline combines all days.
- **Average speed** divides total mileage by total operating hours. Service rankings use the MTA route-level speed feed. **Segment speeds** use a separate GPS source. For each ordered pair, sum distance times trip count and divide by the sum of average travel minutes times trip count, multiplied by 60. Exclude school-only segments and nonpositive travel times, distances or trip counts. Trips in adjacent segments can be the same bus. These counts should never be summed as unique trips.
- **Segment coverage** uses stops in travel order. Project each endpoint onto the display path and discard off-path endpoints farther than about 180 meters. Overlaps can arise from historical service changes or variants. A weighted interval selection maximizes covered stop links, then favors larger trip samples. Gray gaps have no selected match. Colors show below 5, 5 to under 8, 8 to under 12, and at least 12 mph. Lines represent scheduled geometry. The measurements include stop dwell, signals and traffic.
- **Wait assessment** divides passing intervals by the MTA denominator. A gap passes when no more than three minutes over schedule during peak hours and five minutes over otherwise. **Service delivered** divides buses observed at the peak load point by scheduled buses. Ratios over 100% are possible. Peak hours run 7–9 AM and 4–7 PM.
- **Journey performance** weights the share within five minutes of the schedule by customers. Extra waiting and in-vehicle minutes use the same weights. Customer metrics are unavailable by weekday/weekend class.
- **Stop estimates** come from a separate MTA dataset using passenger counters and estimated values for unequipped vehicles. Aggregate the available buckets for each month, direction, route and stop. Counts cover all patterns in that direction, even when only one path is visible. Null values stay missing. Estimates may reflect partial months and cannot be reconciled directly to fare data.
- **Scheduled departures** include only pickups with another stop ahead on that trip. Each stop combines all matching trip patterns in the selected direction. Times are truncated to the minute and stored as deltas within each service day. The suffix `+1` marks an after-midnight departure. These three dates illustrate timetable differences and do not represent every schedule that operated during the year.

## Checking the S78 result

[Open the October report](https://ndxnode.github.io/nyc-bus-explorer/?route=S78&month=2026-10) and choose **Export hourly CSV**. The file has 744 route-hours. For each day class, sum boardings by clock hour and divide by the number of calendar dates in that class.

| October 2026 | Days | All boardings | Busiest hour | Boardings in that hour | Per matching day |
| --- | ---: | ---: | --- | ---: | ---: |
| Monday–Friday | 22 | 63,687 | 7–8 AM | 5,617 | 255.3 |
| Saturday–Sunday | 9 | 14,530 | 4–5 PM | 1,075 | 119.4 |

An independent SODA query grouped the original fare table by day of week and hour. All 48 values agreed with the local weekday and weekend series. After installing the Python dependencies, run `python3 scripts/check_s78.py` to repeat this check against the current public source. Source revisions may change results.

## Rebuilding the extract

The main branch includes all application inputs. The commands below are for refreshing or auditing the data pipeline. Use Python 3.13 and a fresh checkout for a rebuild. A full refresh needs internet access and can take several minutes. Downloads go into the ignored `.cache` directory.

```sh
python3.13 -m venv .venv
. .venv/bin/activate
python -m pip install -r requirements.txt
python scripts/fetch.py
python scripts/stops.py
python scripts/segments.py
python scripts/schedules.py
python scripts/basemap.py
python scripts/neighborhoods.py
python scripts/build.py
python scripts/validate.py
```

MTA's static timetable URLs rotate. The supplied dates require the corresponding service calendars. After these feeds roll forward, use matching archived input files or deliberately choose new service dates and revalidate the network. The repository's processed snapshot remains usable independently of those URLs. Open Data extracts can also be revised. The checksums identify the exact downloaded files, including row order.

For a new study period, update `START` and exclusive `END` in `scripts/fetch.py`, the stop batch roster month in `scripts/stops.py`, the reference days in `scripts/schedules.py` and the snapshot checks, claims and interface date labels. Read [the SQL](scripts/rollup.sql) for aggregation details and [the TypeScript](src/analytics.ts) for the browser calculations.

## Verification and release

`scripts/validate.py` checks every route, timetable, path, segment, station reference and summary. It reconstructs monthly totals from the per-route hourly files and counts shared fare data only once. Vitest checks calendar math, weighted ratios, transfers, matching and URL round trips. Playwright exercises search, date changes, CSV exports, route comparisons, map controls, responsive layouts and automated accessibility rules.

The `main` branch contains the source. The `gh-pages` branch contains the static production output of `npm run build` and a `build.json` file identifying the source revision. Relative asset URLs allow deployment at a project path. There is no server database or scheduled refresh.
