"""Monthly, direction-specific APC boarding estimates. Keep missing samples separate."""

import csv
from concurrent.futures import ThreadPoolExecutor

from fetch import CACHE, END, START, soda


def stop_totals(chunk):
    key = chunk[0].replace("+", "-SBS").replace("/", "-")
    ids = ",".join(f"'{code}'" for code in chunk)
    soda(
        f"estimates/{key}",
        "fvdm-uavx",
        75000,
        select="month,route_id,stop_id,direction_id,sum(estimated_ridership) as boardings,count(estimated_ridership) as samples,count(*) as total",
        where=f"month >= '{START}' and month < '{END}' and route_id in ({ids})",
        group="month,route_id,stop_id,direction_id",
    )


if __name__ == "__main__":
    with (CACHE / "speed.csv").open() as f:
        codes = sorted(
            {r["route_id"] for r in csv.DictReader(f) if r["month"].startswith("2026-11")}
        )
    # Q52+ and Q53+ have a single identifier in the APC data.
    codes.append("Q52/53+")
    groups = [codes[i : i + 5] for i in range(0, len(codes), 5)]
    with ThreadPoolExecutor(max_workers=3) as pool:
        list(pool.map(stop_totals, groups))
