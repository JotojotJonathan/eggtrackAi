"""
Geocoding service for converting addresses to GPS coordinates.
Uses OpenStreetMap's Nominatim API (free, no API key needed).
"""
from geopy.geocoders import Nominatim
from geopy.exc import GeocoderTimedOut, GeocoderServiceError
import time

geolocator = Nominatim(user_agent="eggtrack_ai_capstone_v1")


def _normalize_location_text(value):
    value = str(value or '').strip().lower()
    for prefix in ('province of ', 'city of ', 'municipality of ', 'barangay '):
        if value.startswith(prefix):
            value = value[len(prefix):]
    return value


def _location_matches_buyer(location, buyer):
    raw_address = (getattr(location, 'raw', None) or {}).get('address') or {}
    if not raw_address:
        return True

    candidate_values = [
        raw_address.get(key)
        for key in (
            'state', 'province', 'region', 'county', 'city', 'town',
            'municipality', 'village', 'suburb', 'city_district',
        )
    ]
    candidate_values = [
        _normalize_location_text(value)
        for value in candidate_values
        if value
    ]
    if not candidate_values:
        return True

    province = _normalize_location_text(buyer.province)
    municipality = _normalize_location_text(buyer.municipality)

    if province and not any(
        province in candidate or candidate in province
        for candidate in candidate_values
    ):
        return False

    if municipality and not any(
        municipality in candidate or candidate in municipality
        for candidate in candidate_values
    ):
        return False

    return True


def _geocode_query(query, structured=None):
    if structured:
        location = geolocator.geocode(
            structured,
            timeout=10,
            exactly_one=True,
            addressdetails=True,
            language='en',
        )
    else:
        search_address = query
        if 'philippines' not in search_address.lower():
            search_address = f"{search_address}, Philippines"
        location = geolocator.geocode(
            search_address,
            timeout=10,
            exactly_one=True,
            addressdetails=True,
            language='en',
        )
    return location


def geocode_address(address):
    """
    Convert an address string to (latitude, longitude) tuple.
    Returns None if geocoding fails.
    """
    if not address:
        return None

    try:
        location = _geocode_query(address)
        if location:
            return (location.latitude, location.longitude)
        return None
    except (GeocoderTimedOut, GeocoderServiceError) as e:
        print(f"Geocoding error: {e}")
        return None
    except Exception as e:
        print(f"Unexpected geocoding error: {e}")
        return None


def _buyer_queries(buyer):
    province = (buyer.province or '').strip()
    municipality = (buyer.municipality or '').strip()
    barangay = (buyer.barangay or '').strip()
    purok = (buyer.purok or '').strip()
    landmark = (buyer.landmark or '').strip()
    legacy_address = (getattr(buyer, 'address', '') or '').strip()

    attempts = []
    if legacy_address:
        attempts.append(legacy_address)

    if purok or landmark:
        detail = ', '.join(
            part for part in (purok, landmark) if part
        )
        if barangay:
            detail = f"{detail}, Barangay {barangay}" if detail else f"Barangay {barangay}"
        tail = ', '.join(
            part for part in (municipality, province, 'Philippines') if part
        )
        attempts.append(', '.join(part for part in (detail, tail) if part))
        if purok and landmark:
            attempts.append(
                ', '.join(
                    part for part in (
                        landmark,
                        purok,
                        f"Barangay {barangay}" if barangay else '',
                        municipality,
                        province,
                        'Philippines',
                    ) if part
                )
            )

    if purok and barangay:
        attempts.append(
            ', '.join(
                part for part in (
                    purok,
                    f"Barangay {barangay}",
                    municipality,
                    province,
                    'Philippines',
                ) if part
            )
        )

    if landmark and barangay:
        attempts.append(
            ', '.join(
                part for part in (
                    landmark,
                    f"Barangay {barangay}",
                    municipality,
                    province,
                    'Philippines',
                ) if part
            )
        )

    if barangay:
        attempts.append(
            ', '.join(
                part for part in (
                    f"Barangay {barangay}",
                    municipality,
                    province,
                    'Philippines',
                ) if part
            )
        )

    if municipality:
        attempts.append(
            ', '.join(
                part for part in (municipality, province, 'Philippines') if part
            )
        )

    if province:
        attempts.append(f"{province}, Philippines")

    deduped = []
    seen = set()
    for attempt in attempts:
        normalized = attempt.strip().strip(', ')
        if not normalized or normalized.lower() in seen:
            continue
        seen.add(normalized.lower())
        deduped.append(normalized)
    return deduped


def geocode_buyer(buyer, force=False):
    """
    Geocode a Buyer object using structured address and save coordinates.
    Tries multiple address combinations for accuracy.
    """
    if buyer.location_source == 'MANUAL':
        if buyer.latitude is not None and buyer.longitude is not None:
            return (buyer.latitude, buyer.longitude)
        return None

    if not force and buyer.latitude is not None and buyer.longitude is not None:
        return (buyer.latitude, buyer.longitude)

    attempts = _buyer_queries(buyer)
    for i, address in enumerate(attempts):
        print(f"  Attempt {i + 1}: {address}")
        try:
            location = _geocode_query(address)
        except (GeocoderTimedOut, GeocoderServiceError) as e:
            print(f"Geocoding error: {e}")
            location = None
        except Exception as e:
            print(f"Unexpected geocoding error: {e}")
            location = None

        if location and _location_matches_buyer(location, buyer):
            buyer.latitude = location.latitude
            buyer.longitude = location.longitude
            buyer.location_source = 'AUTO'
            buyer.save(update_fields=['latitude', 'longitude', 'location_source'])
            print(f"Geocoded {buyer.name}: {(buyer.latitude, buyer.longitude)}")
            return (buyer.latitude, buyer.longitude)

        if i < len(attempts) - 1:
            time.sleep(1)

    print(f"Failed to geocode {buyer.name}")
    return None
