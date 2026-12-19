"""Fetch reproducible slices of MTA Open Data. Files are cached only after validation."""

import argparse
import csv
from concurrent.futures import ThreadPoolExecutor
from datetime import date, timedelta
from pathlib import Path
from time import sleep
from zipfile import ZipFile

import requests

CACHE = Path(".cache")
START = date(2025, 12, 1)
END = date(2026, 12, 1)  # exclusive
FEEDS = ["m", "b", "bx", "si", "q", "busco"]
PERFORMANCE = {
    "speed": "cudb-vcni",
    "wait": "v4z4-2h6n",
    "service": "6qwi-vjde",
    "journey": "8mkn-d32t",
}


def fetch(path, url, params=None, limit=None):
    path.parent.mkdir(parents=True, exist_ok=True)
    if path.exists():
        return
    tmp = path.with_suffix(".part")
    for attempt in range(5):
        try:
            response = requests.get(url, params=params, timeout=(15, 180))
            response.raise_for_status()
            tmp.write_bytes(response.content)
            if path.suffix == ".csv":
                with tmp.open(encoding="utf-8-sig", newline="") as f:
                    rows = csv.reader(f)
                    cols = len(next(rows))
                    n = 0
                    for row in rows:
                        if len(row) != cols:
                            raise ValueError("Incomplete CSV")
                        n += 1
                    if n < 1 or n >= limit:
                        raise ValueError(f"Unexpected or capped query result: {n}")
            elif path.suffix == ".zip":
                with ZipFile(tmp) as archive:
                    if "trips.txt" not in archive.namelist() or archive.testzip():
                        raise ValueError("Invalid GTFS archive")
            tmp.replace(path)
            print(f"{path}  {path.stat().st_size:,} bytes", flush=True)
            return
        except (requests.RequestException, ValueError, StopIteration) as exc:
            print(f"{path}: {str(exc)[:160]}", flush=True)
            if attempt == 4:
                raise
            sleep(3 * (2**attempt))


def soda(name, dataset, limit, **terms):
    params = {f"${k}": v for k, v in terms.items()}
    params["$limit"] = limit
    fetch(CACHE / f"{name}.csv", f"https://data.ny.gov/resource/{dataset}.csv", params, limit)


def hourly(start):
    end = min(start + timedelta(days=7), END)
    soda(
        f"hours/{start}",
        "gxb3-akrn",
        100000,
        select="transit_timestamp,bus_route,sum(ridership) as rides,sum(transfers) as xfers,count(*) as rows",
        where=f"transit_timestamp >= '{start}' and transit_timestamp < '{end}'",
        group="transit_timestamp,bus_route",
    )


def performance(key):
    soda(key, PERFORMANCE[key], 100000, where=f"month >= '{START}' and month < '{END}'")


def gtfs(key):
    fetch(CACHE / "gtfs" / f"{key}.zip", f"https://rrgtfsfeeds.s3.amazonaws.com/gtfs_{key}.zip")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "source", choices=["hours", "metrics", "gtfs", "all"], default="all", nargs="?"
    )
    mode = parser.parse_args().source
    with ThreadPoolExecutor(max_workers=3) as pool:
        if mode in ("metrics", "all"):
            list(pool.map(performance, PERFORMANCE))
        if mode in ("gtfs", "all"):
            list(pool.map(gtfs, FEEDS))
        if mode in ("hours", "all"):
            starts = [START + timedelta(days=i) for i in range(0, (END - START).days, 7)]
            list(pool.map(hourly, reversed(starts)))


if __name__ == "__main__":
    main()
