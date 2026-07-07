"""Geofencing helper: is a point inside the admin-drawn school boundary box?"""


def is_within_box(lat, lon, min_lat, max_lat, min_lon, max_lon) -> bool:
    if None in (lat, lon, min_lat, max_lat, min_lon, max_lon):
        return False

    return min_lat <= lat <= max_lat and min_lon <= lon <= max_lon
