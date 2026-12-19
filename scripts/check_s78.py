"""Cross-check the published October curves using a different SODA grouping."""

import csv
import io
import json
from collections import Counter
from datetime import date
from pathlib import Path

import requests


def main():
    query = {
        "$select": (
            "date_extract_dow(transit_timestamp) as dow,"
            "date_extract_hh(transit_timestamp) as hour,sum(ridership) as riders"
        ),
        "$where": (
            "bus_route='S78' and transit_timestamp>='2026-10-01' and transit_timestamp<'2026-11-01'"
        ),
        "$group": "date_extract_dow(transit_timestamp),date_extract_hh(transit_timestamp)",
        "$limit": 400,
    }
    url = "https://data.ny.gov/resource/gxb3-akrn.csv"
    response = requests.get(url, params=query, timeout=120)
    response.raise_for_status()
    rows = list(csv.DictReader(io.StringIO(response.content.decode("utf-8-sig"))))
    if len({(r["dow"], r["hour"]) for r in rows}) != 168 or len(rows) != 168:
        raise RuntimeError("Expected all 168 day-of-week and hour groups.")
    totals = [[0] * 24 for _ in range(2)]
    for row in rows:
        # Socrata day-of-week 0 = Sunday, 6 = Saturday.
        kind = int(int(row["dow"]) in (0, 6))
        totals[kind][int(row["hour"])] += int(row["riders"])
    days = Counter(int(date(2026, 10, day).weekday() >= 5) for day in range(1, 32))
    data = Path(__file__).resolve().parents[1] / "public" / "data"
    index = json.loads((data / "index.json").read_text())
    month = index["meta"]["months"].index("2026-10")
    local = json.loads((data / "history" / "S78.json").read_text())["months"][month]["h"]
    if totals != local:
        diff = [
            (w, h, totals[w][h], local[w][h])
            for w in range(2)
            for h in range(24)
            if totals[w][h] != local[w][h]
        ]
        raise ValueError(f"Source differs from snapshot (weekend, hour, source, snapshot): {diff}")
    for kind, label in enumerate(["Weekdays", "Weekends"]):
        values = totals[kind]
        peak = values.index(max(values))
        print(
            f"{label} ({days[kind]} days) — {sum(values):,} boardings, "
            f"peak at {peak:02d}:00 with {values[peak] / days[kind]:.1f} per matching day"
        )
    print("All 48 hourly totals agree with the public source.")


if __name__ == "__main__":
    main()
