"""Convert OpenStreetMap and Terrarium elevation data to the game's city.json.

Usage: uv run --with pillow --with numpy build_data.py OSM_JSON TILE_DIR PARTS_JSON OUT_JSON
"""
from __future__ import annotations

import json
import math
import sys
from pathlib import Path
from typing import Any

import numpy as np
from PIL import Image

LAT0, LON0 = 48.7356, 19.1457
SOUTH, WEST, NORTH, EAST = 48.715, 19.110, 48.775, 19.175
MX = 111320 * math.cos(math.radians(LAT0))
MZ = 111200.0
STEP = 16
PUBS = [
    ("Bernardov dvor", 48.73349, 19.14229),
    ("Klubovňa", 48.73663, 19.14634),
    ("Mefisto", 48.7373, 19.14538),
    ("Bosorka", 48.73668, 19.14788),
    # Not in OpenStreetMap: estimated from a listing of a pub by the football ground in Na Zábave.
    ("Krčmička Gól", 48.7549, 19.1570),
    ("Pod Lampou", 48.75335, 19.16151),
    ("Zlatá rudlovská krčmička", 48.75135, 19.16389),
]
ROAD_WIDTH = {
    "motorway": 11, "trunk": 11, "primary": 10, "secondary": 9, "tertiary": 8,
    "motorway_link": 6, "trunk_link": 6, "primary_link": 6, "secondary_link": 6, "tertiary_link": 6,
    "residential": 6.5, "unclassified": 6, "living_street": 5.5, "service": 4, "pedestrian": 6,
    "footway": 2, "path": 1.6, "cycleway": 2.4, "steps": 2, "track": 3,
}


def project(lat: float, lon: float) -> tuple[float, float]:
    """Return local metres (x east, z south) for a coordinate."""
    return (lon - LON0) * MX, (LAT0 - lat) * MZ


def points(geometry: list[dict[str, float]]) -> list[int]:
    """Return a flat list of local coordinates in decimetres."""
    out: list[int] = []
    for g in geometry:
        if g:
            x, z = project(g["lat"], g["lon"])
            out += [round(x * 10), round(z * 10)]
    return out


def number(text: str | None) -> float | None:
    """Parse the leading number of an OSM tag, or return None."""
    try:
        return float((text or "").replace("m", "").replace(",", ".").strip())
    except ValueError:
        return None


def height(tags: dict[str, str], area: float) -> float:
    """Return the tagged building height, or estimate it from type and area."""
    tagged = number(tags.get("height"))
    if tagged:
        return tagged
    levels = number(tags.get("building:levels"))
    if levels:
        return levels * 3 + 1
    kind = tags["building"]
    if kind in ("garage", "garages", "shed", "hut", "carport", "roof"):
        return 3
    if kind in ("apartments", "dormitory"):
        return 22
    if kind in ("church", "cathedral"):
        return 15
    if kind in ("retail", "industrial", "warehouse", "supermarket"):
        return 8
    if kind in ("house", "detached", "residential", "terrace"):
        return 6.5
    return 3 if area < 40 else 6.5 if area < 250 else 11


def ring_area(p: list[int]) -> float:
    """Return a flat decimetre ring's area in square metres."""
    n = len(p) // 2
    return abs(sum(p[2 * i] * p[2 * ((i + 1) % n) + 1] - p[2 * ((i + 1) % n)] * p[2 * i + 1] for i in range(n))) / 200


def terrain(tile_dir: Path) -> dict[str, Any]:
    """Resample and smooth the elevation tiles into a regular metre grid."""
    xs, ys = (4530, 4531, 4532), (2820, 2821, 2822, 2823)
    rows = [np.hstack([np.asarray(Image.open(tile_dir / f"t_{x}_{y}.png").convert("RGB"), dtype=float) for x in xs]) for y in ys]
    rgb = np.vstack(rows)
    dem = rgb[..., 0] * 256 + rgb[..., 1] + rgb[..., 2] / 256 - 32768
    kernel = np.exp(-(np.arange(-5, 6) ** 2) / (2 * 2.0**2))
    kernel /= kernel.sum()
    for axis in (0, 1):
        dem = np.apply_along_axis(np.convolve, axis, dem, kernel, "same")
    x0, z0 = project(NORTH, WEST)
    x1, z1 = project(SOUTH, EAST)
    cols, lines = int((x1 - x0) // STEP) + 1, int((z1 - z0) // STEP) + 1
    lon = WEST + np.arange(cols) * STEP / MX
    lat = NORTH - np.arange(lines) * STEP / MZ
    px = ((lon + 180) / 360 * 8192 - xs[0]) * 256 - 0.5
    py = ((1 - np.arcsinh(np.tan(np.radians(lat))) / math.pi) / 2 * 8192 - ys[0]) * 256 - 0.5
    gx, gy = np.meshgrid(px, py)
    ix, iy = gx.astype(int), gy.astype(int)
    fx, fy = gx - ix, gy - iy
    grid = (dem[iy, ix] * (1 - fx) + dem[iy, ix + 1] * fx) * (1 - fy) + (dem[iy + 1, ix] * (1 - fx) + dem[iy + 1, ix + 1] * fx) * fy
    base = float(grid.min())
    print("terrain", cols, lines, "min", round(base), "max", round(float(grid.max())))
    return {"x0": x0, "z0": z0, "step": STEP, "cols": cols, "rows": lines, "base": round(base, 1),
            "h": np.round((grid - base) * 10).astype(int).ravel().tolist()}


KEBABS = [
    ("Da Luigi", 48.7355, 19.14685),
    ("Déjà Vu", 48.73429, 19.14372),
    ("Ozay Kebab", 48.73223, 19.14081),
    # The second Ozay, Kapitulská 12.
    ("Ozay Kebab", 48.73483, 19.14748),
    ("Street Food Aligator", 48.73935, 19.15451),
    ("Aga Big Kebab", 48.7375, 19.15544),
    ("Kebab Trieda SNP", 48.73799, 19.16237),
    ("Big Bang Kebab", 48.75567, 19.16585),
    ("Big Kebab", 48.75861, 19.16729),
]
# Europa SC: footprint and business tower, then the mall's parts with heights in metres.
EUROPA = {173424504: ("mall", 4.5), 292266469: ("tower", 87.0)}
EUROPA_PARTS = {319894463: 19.0, 319894462: 12.5, 319894466: 13.0, 1451075616: 13.0}


def europa(path: Path) -> list[list[Any]]:
    """Return the detailed volumes of the Europa shopping centre."""
    ways = {e["id"]: points(e["geometry"])[:-2] for e in json.loads(path.read_text())["elements"] if e["type"] == "way"}
    return [[ways[i], h, "mall", ""] for i, h in EUROPA_PARTS.items()]


def places(spots: list[tuple[str, float, float]]) -> list[list[Any]]:
    """Return named places in order as [x, z, name] in metres."""
    return [[*(round(v, 1) for v in project(lat, lon)), name] for name, lat, lon in spots]


def main(osm: Path, tile_dir: Path, parts: Path, out: Path) -> None:
    """Write the compact city file."""
    city: dict[str, list[Any]] = {"buildings": [], "roads": [], "rails": [], "rivers": [], "water": [], "forest": [], "grass": []}
    for e in json.loads(osm.read_text())["elements"]:
        t = e.get("tags", {})
        if e["type"] == "relation":
            rings = [points(m["geometry"]) for m in e["members"] if m.get("role") == "outer" and m.get("geometry")]
        else:
            rings = [points(e["geometry"])]
        for p in rings:
            closed = len(p) >= 8 and p[:2] == p[-2:]
            if "building" in t:
                if closed and (area := ring_area(p[:-2])) > 8:
                    kind, tall = EUROPA.get(e["id"], (t["building"], height(t, area)))
                    city["buildings"].append([p[:-2], round(tall, 1), kind, t.get("name", "")])
            elif "highway" in t:
                kind = t["highway"]
                if kind in ROAD_WIDTH and t.get("tunnel") != "yes" and t.get("area") != "yes":
                    bridge = int(t.get("bridge", "no") != "no")
                    city["roads"].append([p, ROAD_WIDTH[kind], kind, t.get("name", ""), bridge, int(t.get("oneway") == "yes" or t.get("junction") == "roundabout")])
            elif t.get("railway") == "rail":
                if t.get("tunnel") != "yes":
                    city["rails"].append([p, int(t.get("bridge", "no") != "no")])
            elif "waterway" in t:
                if t.get("tunnel") not in ("yes", "culvert"):
                    city["rivers"].append([p, 24 if t.get("name") == "Hron" else 7 if t["waterway"] == "river" else 2.5])
            elif closed:
                key = "water" if t.get("natural") == "water" else "forest" if "wood" in (t.get("natural"),) or t.get("landuse") == "forest" else "grass"
                city[key].append(p[:-2])
    city["buildings"] += europa(parts)
    result = {"terrain": terrain(tile_dir), "pubs": places(PUBS), "kebabs": places(KEBABS), **city}
    out.write_text(json.dumps(result, ensure_ascii=False, separators=(",", ":")).replace("],[[", "],\n[["))
    print({k: len(v) for k, v in city.items()}, out.stat().st_size)


if __name__ == "__main__":
    main(*(Path(a) for a in sys.argv[1:5]))
