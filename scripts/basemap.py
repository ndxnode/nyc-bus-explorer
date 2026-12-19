"""Simplified land polygons for the local map fallback."""

import json

from fetch import CACHE, fetch
from schedules import DATA, save
from shapely.geometry import shape

if __name__ == "__main__":
    path = CACHE / "borough.geojson"
    fetch(path, "https://data.cityofnewyork.us/resource/gthc-hcne.geojson?$limit=10")
    features = json.loads(path.read_text())["features"]
    assert len(features) == 5
    land = []
    for f in features:
        for poly in shape(f["geometry"]).geoms:
            if poly.area > 1e-7:
                land.append(
                    [
                        [
                            [round(x, 5), round(y, 5)]
                            for x, y in poly.simplify(0.00015).exterior.coords
                        ]
                    ]
                )
    save(DATA / "land.geojson", {"type": "MultiPolygon", "coordinates": land})
