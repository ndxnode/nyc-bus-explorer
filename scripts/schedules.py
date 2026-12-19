"""Derive paths, stops and three reference timetables from the MTA static feeds."""

import csv
import json
import re
from collections import Counter, defaultdict
from datetime import datetime
from io import TextIOWrapper
from itertools import groupby
from pathlib import Path
from zipfile import ZipFile

from fetch import CACHE, FEEDS
from shapely.geometry import LineString

# Non-holiday Tuesday and the following weekend, within the last complete month.
DATES = ["20261117", "20261121", "20261122"]
DATA = Path("public/data")


def save(path, obj):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(
        json.dumps(obj, ensure_ascii=False, separators=(",", ":"), allow_nan=False) + "\n"
    )


def canonical(code):
    return re.sub(r"^Q0([6-9])$", r"Q\1", code.upper()).replace("+", "-SBS")


def rows(archive, name):
    with archive.open(f"{name}.txt") as stream:
        yield from csv.DictReader(TextIOWrapper(stream, encoding="utf-8-sig", newline=""))


def services(archive):
    days = [datetime.strptime(date, "%Y%m%d").strftime("%A").lower() for date in DATES]
    active = defaultdict(set)
    for row in rows(archive, "calendar"):
        for i, date in enumerate(DATES):
            if row[days[i]] == "1" and row["start_date"] <= date <= row["end_date"]:
                active[row["service_id"]].add(i)
    for row in rows(archive, "calendar_dates"):
        if row["date"] in DATES:
            days = active[row["service_id"]]
            action = days.add if row["exception_type"] == "1" else days.discard
            action(DATES.index(row["date"]))
    return active


def title(name):
    name = re.sub(r"^\+?SELECT BUS( SERVICE)?\s*", "", name, flags=re.IGNORECASE)
    name = re.split(r"\s+via\s+", name, flags=re.IGNORECASE)[0]
    return re.sub(
        r"\b(Jfk|Lga|Lirr|Nyc|Sbs|Un|Si|Qcc|Bmcc|Csi|Nyu|Lga|Dumbo|Jfk|Fdr|Wtc|Bcc)\b",
        lambda m: m[0].upper(),
        name.title(),
    ).replace("Laguardia", "LaGuardia")


def read_feed(key):
    def new_dir():
        return {
            "paths": Counter(),
            "stops": defaultdict(lambda: [[], [], []]),
            "tripCount": [0, 0, 0],
        }

    with ZipFile(CACHE / "gtfs" / f"{key}.zip") as archive:
        active = services(archive)
        routes = {r["route_id"]: r for r in rows(archive, "routes")}
        trips = {r["trip_id"]: r for r in rows(archive, "trips") if active[r["service_id"]]}
        stops = {
            int(r["stop_id"]): [
                title(r["stop_name"]),
                round(float(r["stop_lon"]), 6),
                round(float(r["stop_lat"]), 6),
            ]
            for r in rows(archive, "stops")
        }
        shapes = defaultdict(list)
        for r in rows(archive, "shapes"):
            shapes[r["shape_id"]].append(
                (int(r["shape_pt_sequence"]), float(r["shape_pt_lon"]), float(r["shape_pt_lat"]))
            )
        route_dirs = defaultdict(lambda: defaultdict(new_dir))
        seen = set()
        with archive.open("stop_times.txt") as stream:
            reader = csv.reader(TextIOWrapper(stream, encoding="utf-8-sig", newline=""))
            cols = next(reader)
            assert cols[:6] == [
                "trip_id",
                "arrival_time",
                "departure_time",
                "stop_id",
                "stop_sequence",
                "pickup_type",
            ]
            for trip_id, group in groupby(reader, lambda r: r[0]):
                t = trips.get(trip_id)
                if not t:
                    continue
                assert trip_id not in seen
                seen.add(trip_id)
                days = active[t["service_id"]]
                direction = route_dirs[t["route_id"]][int(t["direction_id"])]
                visits = sorted(group, key=lambda row: int(row[4]))
                seq = tuple(int(r[3]) for r in visits)
                direction["paths"][(t["shape_id"], t["trip_headsign"], seq)] += len(days)
                for day in days:
                    direction["tripCount"][day] += 1
                for i, row in enumerate(visits):
                    board = direction["stops"][int(row[3])]
                    # GTFS can leave the default pickup flag at a terminal. A
                    # final arrival has no onward departure on this trip.
                    if i == len(visits) - 1 or row[5] == "1":
                        continue
                    h, m, _ = map(int, row[2].split(":"))
                    for day in days:
                        board[day].append(h * 60 + m)
        assert seen == set(trips), f"Unlinked trips in {key}"
        print(key, len(seen), "trips", len(route_dirs), "routes", flush=True)
        for code, dirs in sorted(route_dirs.items()):
            info = routes[code]
            rid = canonical(code)
            route = {
                "id": rid,
                "label": info["route_short_name"],
                "title": info["route_long_name"]
                .replace(" - ", " – ")
                .replace(" -spring", " – Spring"),
                "via": re.sub(r"^Select Bus Service ", "", info["route_desc"], flags=re.IGNORECASE),
            }
            line = {"directions": [], "stops": {}}
            timetable = {}
            for n, direction in sorted(dirs.items()):
                timetable[n] = {}
                for sid, visits in sorted(direction["stops"].items()):
                    line["stops"][sid] = stops[sid]
                    # Minutes are delta coded separately for each stop and service date.
                    series = []
                    for times in visits:
                        times.sort()
                        series.append([t - prev for t, prev in zip(times, [0] + times)])
                    timetable[n][sid] = series
                paths = []
                added = set()
                for (shape, sign, seq), count in direction["paths"].most_common():
                    if (shape, seq) in added:
                        continue
                    added.add((shape, seq))
                    curve = LineString([(x, y) for _, x, y in sorted(shapes[shape])])
                    coords = [
                        [round(x, 5), round(y, 5)] for x, y in curve.simplify(0.000035).coords
                    ]
                    paths.append({"headsign": title(sign), "order": seq, "line": coords})
                line["directions"].append(
                    {"id": n, "trips": direction["tripCount"], "paths": paths}
                )
            save(DATA / "routes" / f"{rid}.json", line)
            save(DATA / "times" / f"{rid}.json", timetable)
            yield route


def main():
    catalog = {}
    station_index = {}
    overview = {}
    for feed in FEEDS:
        for r in read_feed(feed):
            rid = r["id"]
            assert rid not in catalog, rid
            catalog[rid] = r
            line = json.loads((DATA / "routes" / f"{rid}.json").read_text())
            for sid, (name, lng, lat) in line["stops"].items():
                station_index.setdefault(sid, [name, []])[1].append(rid)
            overview[rid] = [
                [
                    [round(x, 5), round(y, 5)]
                    for x, y in LineString(d["paths"][0]["line"]).simplify(0.00025).coords
                ]
                for d in line["directions"]
            ]
    save(CACHE / "catalog.json", catalog)
    save(DATA / "stations.json", dict(sorted(station_index.items())))
    save(DATA / "network.json", overview)
    print(len(catalog), "routes /", len(station_index), "stops")


if __name__ == "__main__":
    main()
