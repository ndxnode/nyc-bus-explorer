# NYC Bus Explorer

[**Open the interactive map**](https://ndxnode.github.io/nyc-bus-explorer/) · [Rank routes](https://ndxnode.github.io/nyc-bus-explorer/?view=rankings) · [Compare service](https://ndxnode.github.io/nyc-bus-explorer/?view=compare) · [Data and methods](DATA.md)

When is a bus busiest? Where does it slow down? Does Select Bus Service perform differently from the local bus on the same corridor? NYC Bus Explorer brings fare records, GPS observations, stop estimates and scheduled trips together in a browser.

[![NYC Bus Explorer showing the M15-SBS through Manhattan alongside weekday and weekend ridership curves](public/preview.png)](https://ndxnode.github.io/nyc-bus-explorer/)

## Try an investigation

| Question | Open a view | What to look for |
| --- | --- | --- |
| Which Queens routes carry the most people at 8 AM on weekdays? | [Filtered rankings](https://ndxnode.github.io/nyc-bus-explorer/?view=rankings&area=Queens&day=weekday&hour=8) | Change the hour or switch to weekends. |
| How do local and Select buses on First and Second Avenues compare? | [M15 and M15-SBS](https://ndxnode.github.io/nyc-bus-explorer/?view=compare&compare=M15-SBS%2CM15) | Compare both peak hours, travel speeds and wait assessment. |
| Where does the B62 run slowly? | [GPS segment speeds](https://ndxnode.github.io/nyc-bus-explorer/?route=B62&tab=service&layer=speeds) | Select a stretch, change the time band, then reverse direction. |
| Did the S78 have a different rush hour on weekends? | [October 2026](https://ndxnode.github.io/nyc-bus-explorer/?route=S78&month=2026-10) | Compare the hourly curves and the day-of-week heatmap. |

Press **/** or **⌘/Ctrl + K** to search. Enter a route, stop ID, street or neighborhood. A small set of question patterns also opens the corresponding filters. Try `fastest Brooklyn buses on weekends`. Search previews the answer and the filters it understood before you open a chart. For example, `S78 weekday ridership in October` returns 63,687 total boardings and 2,895 per weekday.

## Findings

The M15-SBS had the highest average daily boardings among the 342 routes with individually comparable fare data from December 2025 through November 2026. Across that period, it averaged **19,749 daily boardings** and **7.85 mph**. The M15 local averaged **12,660** and **6.46 mph**. Their weekday peaks were eight in the morning and five in the afternoon respectively. The two routes have different stopping patterns and passenger mixes, so this comparison alone cannot establish the effect of Select Bus Service.

The S78 illustrates why dates matter. Weekday boardings peaked at **7 AM** in October and across the full year. Its weekend peak moved from **3 PM** over the full year to **4 PM** in October. [Reproduce the calculation with the hourly export](DATA.md#checking-the-s78-result).

## How it works

- **Python, SQL and DuckDB** process 102,492,000 hourly fare-class records, 34,826,092 stop-counter rows and 5,796,937 GPS segment aggregates. The pipeline keeps the counts behind service ratios so combined metrics use appropriate weights.
- **GTFS and Shapely** connect 345 scheduled routes, 1,507 trip patterns, 130,119 trips on three sample dates and 13,463 stop IDs. A spatial join enables neighborhood search across all five boroughs.
- **TypeScript, React and MapLibre** render the interactive map, charts, heatmaps, comparisons and CSV downloads. The browser fetches detailed series by route. Rankings and comparisons use a separate monthly summary.
- **GitHub Pages** serves the site as static files. Search runs locally, shared URLs encode the selected view and bookmarks stay in browser storage. Background streets and labels use OpenFreeMap. If tiles or WebGL are unavailable, a local SVG map preserves the route paths, stops, speed sections and borough filters.

The snapshot covers **December 1, 2025 – November 30, 2026**. The schedule tab uses **November 17, 21 and 22, 2026**. Use [MTA Bus Time](https://bustime.mta.info/) for current arrivals.

## Run locally

Use Node.js 22.12 or later in the 22.x line. The processed snapshot is committed, so the app works without a database setup or an API key.

```sh
npm ci
npm run dev
```

### Verification

```sh
npm run check
npm test
npm run data:verify
npm run build
npx playwright install chromium
npm run test:e2e
```

The offline data check uses a standard Python 3 installation. Browser tests start the built app on a local preview port. To reuse an existing preview, set `SITE` to its base URL including the trailing slash. Use `PLAYWRIGHT_CHANNEL=chrome` to run against an installed Google Chrome.

[Data and methods](DATA.md) documents the source feeds, field definitions, aggregation, limitations and rebuild steps. [The glossary](CONTEXT.md) defines the main transit terms. [Third-party notices](public/THIRD_PARTY_NOTICES.txt) cover the software and typefaces.

Independent project by [Andy Wu](https://github.com/ndxnode). The MTA supplies public data and does not endorse this project. Street map © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), via [OpenFreeMap](https://openfreemap.org/) and [OpenMapTiles](https://openmaptiles.org/).
