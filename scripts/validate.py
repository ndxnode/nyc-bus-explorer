"""Offline integrity checks for every published route. Uses the standard library."""

import json
from collections import defaultdict
from datetime import date, timedelta
from itertools import accumulate
from math import isfinite
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1] / "public" / "data"


def read(name):
    return json.loads((ROOT / (name + ".json")).read_text())


def check():
    data = read("index")
    routes, meta = data["routes"], data["meta"]
    ids = {r["id"] for r in routes}
    start = date.fromisoformat(meta["start"])
    days = (date.fromisoformat(meta["end"]) - start).days + 1
    assert len(ids) == len(routes) == 345
    assert len({r["borough"] for r in routes}) == 5
    assert meta["inputRows"] == 102_492_000 and meta["routeHours"] == 3_942_000
    assert days * 24 == meta["hours"] == 8760
    assert len(meta["dates"]) == 3 and len(meta["months"]) == 12
    assert len(read("sources")) == 53 + 70 + 12 + 6 + 4 + 2
    stations, network, rank = read("stations"), read("network"), read("rank")
    assert ids == set(network) == set(rank)
    for folder in ("routes", "times", "counts", "segments", "history"):
        assert {p.stem for p in (ROOT / folder).glob("*.json")} == ids, folder
    day_keys = []
    for n in range(days):
        d = start + timedelta(days=n)
        day_keys.append((meta["months"].index(d.strftime("%Y-%m")), int(d.weekday() >= 5)))

    trips = patterns = 0
    families = {}
    unique = defaultdict(set)
    for r in routes:
        key = r["id"]
        assert r["areas"] and r["title"] and r["label"], key
        history = read(f"history/{key}")
        h, x, months = history["rides"], history["transfers"], history["months"]
        assert months == rank[key] and len(months) == 12
        if r["fare"] is None:
            assert key == "Q70-SBS" and not h and not x
        else:
            assert len(h) == len(x) == 24 * days
            assert all(0 <= t <= v for t, v in zip(x, h)), key
            assert sum(h) == families.setdefault(r["fare"], sum(h)), key
            assert sum(h) > 0
            # Independently reconstruct month, day class and hour totals from
            # the unaggregated browser series. Transfers remain a subset.
            check_h = [[[0] * 24 for _ in range(2)] for _ in months]
            check_x = [[0, 0] for _ in months]
            for i, (m, w) in enumerate(day_keys):
                for hour in range(24):
                    check_h[m][w][hour] += h[i * 24 + hour]
                    check_x[m][w] += x[i * 24 + hour]
            assert check_h == [m["h"] for m in months], key
            assert check_x == [m["x"] for m in months], key
        for m in months:
            assert len(m["j"]) == 2 and len(m["p"]) == 4
            for mi, hrs, ok, n, ran, planned in m["p"]:
                assert 0 <= ok <= n and mi >= 0 and hrs >= 0 and min(ran, planned) >= 0
            for weight, wait, ride, within in m["j"]:
                assert (
                    all(map(isfinite, (weight, wait, ride, within)))
                    and 0 <= within <= weight + 1e-5
                )
        geo = read(f"routes/{key}")
        times = read(f"times/{key}")
        counts = read(f"counts/{key}")
        segments = read(f"segments/{key}")
        assert counts and segments
        assert len(geo["stops"]) == r["stopCount"]
        assert 1 <= len(geo["directions"]) == len(network[key]) <= 2
        for sid, (name, lng, lat) in geo["stops"].items():
            assert name and -74.4 < lng < -73.5 and 40.35 < lat < 41.1
            unique[sid].add(key)
        for d in geo["directions"]:
            n = str(d["id"])
            assert d["paths"] and sum(d["trips"]) > 0
            trips += sum(d["trips"])
            for path in d["paths"]:
                assert len(path["line"]) >= 2 and len(path["order"]) >= 2 and path["headsign"]
                assert all(str(s) in times[n] and str(s) in geo["stops"] for s in path["order"])
                patterns += 1
            for series in times[n].values():
                assert len(series) == 3
                for deltas in series:
                    assert all(isinstance(dt, int) and dt >= 0 for dt in deltas)
                    assert all(t < 48 * 60 for t in accumulate(deltas))
        for by_stop in counts.values():
            for estimates in by_stop.values():
                assert len(estimates) == 12
                assert all(v is None or (v[0] >= 0 and 0 < v[1] <= v[2]) for v in estimates)
        for a, b, values in segments:
            assert a and b and len(values) == 48
            assert all(v is None or min(v) > 0 for v in values)
    assert len(stations) == len(unique) == meta["stops"]
    assert all(set(stations[sid][1]) == bus_ids for sid, bus_ids in unique.items())
    assert trips == meta["trips"]
    assert sum(families.values()) == meta["faresInScope"]
    print(
        f"Validated {len(ids)} routes, {patterns:,} patterns, {trips:,} trips and {len(unique):,} stops."
    )
    print(f"Reconciled {len(families)} fare series covering {sum(families.values()):,} boardings.")


if __name__ == "__main__":
    if not __debug__:
        raise RuntimeError("Run without -O so that assertions are enabled.")
    check()
