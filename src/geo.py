"""Geofencing helpers: is a point inside an admin-drawn school boundary?

Two boundary shapes are supported so we work with whatever the DB holds:
  - polygon : {"polygon": [[lat, lon], ...]}  (what the live DB stores)
  - box     : {"min_lat", "max_lat", "min_lon", "max_lon"}  (legacy rectangle)
"""


def is_within_box(lat, lon, min_lat, max_lat, min_lon, max_lon) -> bool:
    if None in (lat, lon, min_lat, max_lat, min_lon, max_lon):
        return False

    return min_lat <= lat <= max_lat and min_lon <= lon <= max_lon


def point_in_polygon(lat, lon, polygon) -> bool:
    """Ray-casting point-in-polygon test. `polygon` is a list of [lat, lon] vertices."""
    if lat is None or lon is None or not polygon:
        return False

    pts = [p for p in polygon if p and len(p) >= 2]
    n = len(pts)
    if n < 3:
        return False

    inside = False
    j = n - 1
    for i in range(n):
        yi, xi = pts[i][0], pts[i][1]   # lat, lon
        yj, xj = pts[j][0], pts[j][1]

        intersects = ((yi > lat) != (yj > lat)) and (
            lon < (xj - xi) * (lat - yi) / ((yj - yi) or 1e-12) + xi
        )
        if intersects:
            inside = not inside
        j = i

    return inside


def is_within_area(lat, lon, area) -> bool:
    """Unified check that adapts to whichever boundary shape an area row carries."""
    if not area:
        return False

    polygon = area.get("polygon")
    if polygon:
        return point_in_polygon(lat, lon, polygon)

    if area.get("min_lat") is not None:
        return is_within_box(
            lat, lon,
            area["min_lat"], area["max_lat"],
            area["min_lon"], area["max_lon"],
        )

    return False
