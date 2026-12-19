"""Build per-route JSON and the citywide comparison cube from the cached slices."""

import csv
import hashlib
import json
import re
from collections import defaultdict
from datetime import timedelta
from pathlib import Path

import duckdb
from fetch import CACHE, END, FEEDS, PERFORMANCE, START
from schedules import DATA, DATES, canonical, save

MONTHS = sorted({(START + timedelta(days=i)).strftime("%Y-%m") for i in range((END - START).days)})
DURATION = (END - START).days * 24


def enrich(routes):
    with (CACHE / "speed.csv").open() as f:
        for r in csv.DictReader(f):
            key = canonical(r["route_id"])
            if key not in routes:
                continue
            item = routes[key]
            item["borough"] = r["borough"]
            item["kind"] = (
                "SBS"
                if key.endswith("-SBS")
                else ("Express" if r["trip_type"] == "EXP" else "Local/Limited")
            )
    for rid, info in routes.items():
        assert info.get("borough") and info.get("kind")
        info["title"] = (
            info["title"]
            .replace("Jfk", "JFK")
            .replace("Airtrain", "AirTrain")
            .replace("Dwntn Bklyn", "Downtown Brooklyn")
            .replace(" Lga", " LGA")
            .replace(" Sbs Vis Woodhaven/Cross Bay", "")
            .replace("Bklyn", "Brooklyn")
        )
        info["via"] = re.sub(r"^via ", "via ", info["via"], flags=re.IGNORECASE).replace(
            "Bklyn", "Brooklyn"
        )
        if rid == "Q70-SBS":
            info["fare"] = None
        elif rid in ("Q52-SBS", "Q53-SBS"):
            info["fare"] = "Q52-Q53"
        else:
            info["fare"] = rid


def empty_month():
    return {
        "h": [[0] * 24 for _ in range(2)],
        "x": [0, 0],
        "p": [[0] * 6 for _ in range(4)],
        "j": [[0] * 4 for _ in range(2)],
    }


def export_segments(routes):
    # Each pair is directional. Slot = month * 4 + weekend * 2 + offpeak.
    segments = defaultdict(dict)
    observations = 0
    for i, ym in enumerate(MONTHS):
        with (CACHE / "segments" / f"{ym}.csv").open() as source:
            for item in csv.DictReader(source):
                route = canonical(item["route_id"])
                if route not in routes:
                    continue
                observations += int(item["samples"])
                key = int(item["a"]), int(item["b"])
                pair = segments[route].setdefault(key, [None] * (4 * len(MONTHS)))
                slot = 4 * i + 2 * int(item["wk"]) + int(item["p"])
                assert pair[slot] is None
                pair[slot] = [
                    round(float(item["miles"]), 5),
                    round(float(item["minutes"]), 5),
                    int(item["trips"]),
                ]
    assert set(segments) == set(routes)
    for route, pairs in segments.items():
        save(DATA / "segments" / f"{route}.json", [[a, b, pairs[a, b]] for a, b in sorted(pairs)])
    return observations


def main():
    routes = json.loads((CACHE / "catalog.json").read_text())
    enrich(routes)
    areas = json.loads((CACHE / "neighborhoods.json").read_text())
    for rid, info in routes.items():
        info["areas"] = areas[rid]
    db = duckdb.connect(config={"threads": 4, "memory_limit": "2400MB"})
    db.execute("CREATE TEMP TABLE catalog (id VARCHAR PRIMARY KEY)")
    db.executemany("INSERT INTO catalog VALUES (?)", [(k,) for k in routes])
    db.execute(Path("scripts/rollup.sql").read_text())

    raw, collapsed, clocks, invalid = db.execute("""
        SELECT sum(raw_rows),count(*),count(distinct ts),
               countif(rides < 0 OR xfers < 0 OR xfers > rides OR rides IS NULL OR xfers IS NULL)
        FROM fares
    """).fetchone()
    assert clocks == DURATION and invalid == 0
    assert (
        db.execute(
            "SELECT COUNT(*) FROM (SELECT id,ts FROM fares GROUP BY ALL HAVING COUNT(*) <> 1)"
        ).fetchone()[0]
        == 0
    )
    assert db.execute("SELECT min(ts)::DATE,max(ts)::DATE FROM fares").fetchone() == (
        START,
        END - timedelta(days=1),
    )

    stats = {rid: [empty_month() for _ in MONTHS] for rid in routes}
    from_fares = defaultdict(list)
    for rid, r in routes.items():
        if r["fare"]:
            from_fares[r["fare"]].append(rid)
    for k, m, weekend, h, n, x in db.execute("FROM by_hour").fetchall():
        for rid in from_fares[k]:
            obj = stats[rid][MONTHS.index(m)]
            obj["h"][weekend][h] = n
            obj["x"][weekend] += x
    for k, m, w, p, *nums in db.execute("FROM performance").fetchall():
        if k in stats:
            stats[k][MONTHS.index(m)]["p"][2 * w + p] = nums
    for k, m, p, *nums in db.execute("FROM journeys").fetchall():
        if k in stats:
            stats[k][MONTHS.index(m)]["j"][p] = nums

    histories = db.execute("""
        SELECT id, list(rides ORDER BY ts), list(xfers ORDER BY ts)
        FROM history GROUP BY id ORDER BY id
    """)
    series = {}
    while (item := histories.fetchone()) is not None:
        k, rides, xfers = item
        assert len(rides) == len(xfers) == DURATION
        series[k] = (rides, xfers)

    stops = defaultdict(lambda: defaultdict(dict))
    for k, m, d, s, n, count, possible in db.execute(
        "FROM counters ORDER BY id,direction,stop,ym"
    ).fetchall():
        for rid in ("Q52-SBS", "Q53-SBS") if k == "Q52/53-SBS" else (k,):
            record = stops[rid][d].setdefault(s, [None] * len(MONTHS))
            record[MONTHS.index(m)] = [n, count, possible] if count else None
    assert set(routes) == set(stops), set(routes) ^ set(stops)
    trips = 0
    for rid, r in routes.items():
        line = json.loads((DATA / "routes" / f"{rid}.json").read_text())
        trips += sum(sum(obj["trips"]) for obj in line["directions"])
        r["stopCount"] = len(line["stops"])
        rides, xfers = series[r["fare"]] if r["fare"] else ([], [])
        assert sum(rides) == sum(sum(m["h"][0]) + sum(m["h"][1]) for m in stats[rid])
        assert sum(xfers) == sum(sum(m["x"]) for m in stats[rid])
        save(
            DATA / "history" / f"{rid}.json",
            {"rides": rides, "transfers": xfers, "months": stats[rid]},
        )
        save(DATA / "counts" / f"{rid}.json", stops[rid])
    save(DATA / "rank.json", stats)
    apc_rows, measured = db.execute("SELECT sum(possible),sum(samples) FROM counters").fetchone()
    observed = export_segments(routes)
    meta = {
        "segmentRows": observed,
        "start": str(START),
        "end": str(END - timedelta(days=1)),
        "months": MONTHS,
        "dates": [f"{dt[:4]}-{dt[4:6]}-{dt[6:]}" for dt in DATES],
        "inputRows": raw,
        "routeHours": collapsed,
        "hours": clocks,
        "stopRows": apc_rows,
        "stopSamples": measured,
        "trips": trips,
        "stops": len(json.loads((DATA / "stations.json").read_text())),
        "faresInScope": db.execute("SELECT sum(rides) FROM history").fetchone()[0],
    }
    save(DATA / "index.json", {"meta": meta, "routes": list(routes.values())})
    print(meta)
    paths = [
        *sorted((CACHE / "hours").glob("*.csv")),
        *sorted((CACHE / "estimates").glob("*.csv")),
        *[CACHE / f"{f}.csv" for f in PERFORMANCE],
        *[CACHE / "gtfs" / f"{f}.zip" for f in FEEDS],
    ]
    paths.extend([CACHE / "ntas.geojson", CACHE / "borough.geojson"])
    paths.extend(sorted((CACHE / "segments").glob("*.csv")))
    hashes = {str(p.relative_to(CACHE)): hashlib.sha256(p.read_bytes()).hexdigest() for p in paths}
    (DATA / "sources.json").write_text(json.dumps(hashes, indent=2) + "\n")


if __name__ == "__main__":
    main()
