"""Build the private Worker binding from an offline Valhalla graph and public pin config."""
import argparse
import json
import math
from pathlib import Path

from valhalla import Actor


CBD = {"lat": -34.9285, "lng": 138.6007}
SUBURBS = ("fulham", "clapham", "oaklands-park")


def read_point(value):
    lat, lng = value["lat"], value["lng"]
    if (not math.isfinite(lat) or not math.isfinite(lng)
            or not -35.2 < lat < -34.7 or not 138.35 < lng < 138.8):
        raise ValueError("Expected an Adelaide map point")
    return {"lat": lat, "lng": lng}


def preview(actor, origin):
    locations = [{"lat": p["lat"], "lon": p["lng"], "radius": 100} for p in (origin, CBD)]
    trip = actor.route({"costing": "auto", "locations": locations, "units": "kilometers",
                        "shape_format": "polyline6"})["trip"]
    (leg,) = trip["legs"]
    return {
        "origin": origin,
        "shape": leg["shape"],
        "distanceMeters": round(trip["summary"]["length"] * 1000),
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--config", type=Path, required=True, help="Local Valhalla graph configuration")
    parser.add_argument("--points", type=Path, required=True, help="Private copy of public map pins, JSON")
    parser.add_argument("--output", type=Path, required=True, help="Write to a private path outside Git")
    args = parser.parse_args()
    points = json.loads(args.points.read_text())
    actor = Actor(str(args.config.resolve()))
    routes = {slug: preview(actor, read_point(points[slug])) for slug in SUBURBS}
    for slug, route in routes.items():
        if not 8 <= len(route["shape"]) <= 3000 or not 1000 <= route["distanceMeters"] <= 30000:
            raise ValueError(f"Unexpected route geometry for {slug}")
    encoded = json.dumps(routes, separators=(",", ":"))
    if len(encoded.encode()) > 5000:
        raise ValueError("Route previews exceed the Worker binding limit")
    args.output.write_text(encoded + "\n")


if __name__ == "__main__":
    main()
