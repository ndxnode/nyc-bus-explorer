"""Spatial join scheduled stops to NYC Planning's statistical neighborhood areas."""

import json
import re
from collections import defaultdict

from shapely import STRtree, Point
from shapely.geometry import shape
from shapely.ops import polylabel

from fetch import CACHE, fetch
from schedules import DATA, save


def main():
    path = CACHE / "ntas.geojson"
    fetch(path, "https://data.cityofnewyork.us/resource/9nt8-h7nd.geojson?$limit=600")
    features = json.loads(path.read_text())["features"]
    polygons = [shape(f["geometry"]) for f in features]
    tree = STRtree(polygons)
    properties = [f["properties"] for f in features]
    used = defaultdict(set)
    codes = {}
    labels = []
    for poly, p in zip(polygons, properties):
        code, name = p["nta2020"], p["ntaname"]
        codes[code] = name
        park = p["ntatype"] != "0"
        if park and name not in (
            "Central Park",
            "Prospect Park",
            "Van Cortlandt Park",
            "Forest Park",
            "Bronx Park",
            "Marine Park",
            "Flushing Meadows-Corona Park",
            "Pelham Bay Park",
            "Green-Wood Cemetery",
        ):
            continue
        # Use a point inside the largest connected part of the area for map text.
        part = max(poly.geoms, key=lambda p: p.area)
        loc = polylabel(part, tolerance=0.0004)
        short = re.sub(r" \((North|South|East|West|Central)\)", "", name)
        if len(short) > 20 and "-" in short and not short.startswith(("Bedford-", "Co-op")):
            short = short.split("-")[0]
        labels.append(
            {
                "type": "Feature",
                "geometry": {"type": "Point", "coordinates": [round(loc.x, 5), round(loc.y, 5)]},
                "properties": {"name": short, "park": park, "rank": round(-part.area * 1e7)},
            }
        )
    for id in json.loads((CACHE / "catalog.json").read_text()):
        stops = json.loads((DATA / "routes" / f"{id}.json").read_text())["stops"]
        for sid, (_, x, y) in stops.items():
            indices = tree.query(Point(x, y), predicate="intersects")
            for n in indices:
                used[id].add(properties[n]["nta2020"])
    save(DATA / "areas.geojson", {"type": "FeatureCollection", "features": labels})
    save(
        CACHE / "neighborhoods.json",
        {r: [codes[k] for k in sorted(names)] for r, names in used.items()},
    )
    print(len(used), "routes matched to", len(set.union(*used.values())), "areas")


if __name__ == "__main__":
    main()
