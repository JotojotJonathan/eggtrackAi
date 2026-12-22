"""
Geocoding service for converting addresses to GPS coordinates.
Uses OpenStreetMap's Nominatim API (free, no API key needed).
"""
from geopy.geocoders import Nominatim
from geopy.exc import GeocoderTimedOut, GeocoderServiceError
import re
import time

geolocator = Nominatim(user_agent="eggtrack_ai_capstone_v1")

_BARANGAY_FIELDS = (
    'village', 'suburb', 'hamlet', 'neighbourhood', 'quarter',
    'city_district', 'borough', 'locality',
)
_MUNICIPALITY_FIELDS = (
    'municipality', 'city', 'town', 'city_district', 'county',
)
_PROVINCE_FIELDS = (
    'state', 'province', 'region', 'state_district', 'county',
)


def _normalize_location_text(value):
    text = str(value or '').strip().lower()
    text = re.sub(r'[^a-z0-9]+', ' ', text).strip()
    prefixes = (
        'province of ', 'city of ', 'municipality of ',
        'barangay ', 'brgy ',
    )
    changed = True
    while changed:
        changed = False
        for prefix in prefixes:
            if text.startswith(prefix):
                text = text[len(prefix):].strip()
                changed = True
    if text.endswith(' city'):
        text = text[:-5].strip()
    return text


def _raw_address_values(raw_address, keys):
    values = []
    for key in keys:
        value = raw_address.get(key)
        if isinstance(value, str):
            normalized = _normalize_location_text(value)
            if normalized:
                values.append(normalized)
    return values


def _location_matches_buyer(location, buyer):
    raw_address = (getattr(location, 'raw', None) or {}).get('address') or {}
    if not raw_address:
        return False

    expected_province = _normalize_location_text(buyer.province)
    expected_municipality = _normalize_location_text(buyer.municipality)
    expected_barangay = _normalize_location_text(buyer.barangay)

    if not (expected_province or expected_municipality or expected_barangay):
        return True

    if expected_province:
        candidates = _raw_address_values(raw_address, _PROVINCE_FIELDS)
        if expected_province not in candidates:
            return False

    if expected_municipality:
        candidates = _raw_address_values(raw_address, _MUNICIPALITY_FIELDS)
        if expected_municipality not in candidates:
            return False

    if expected_barangay:
        candidates = _raw_address_values(raw_address, _BARANGAY_FIELDS)
        if expected_barangay not in candidates:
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
            country_codes='ph',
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
            country_codes='ph',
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


def _compose_query(parts):
    return ', '.join(
        str(part).strip()
        for part in parts
        if part is not None and str(part).strip()
    )


def _buyer_queries(buyer):
    province = (buyer.province or '').strip()
    municipality = (buyer.municipality or '').strip()
    barangay = (buyer.barangay or '').strip()
    purok = (buyer.purok or '').strip()
    landmark = (buyer.landmark or '').strip()
    legacy_address = (getattr(buyer, 'address', '') or '').strip()

    tail = (municipality, province, 'Philippines')
    attempts = []

    if barangay:
        barangay_text = f"Barangay {barangay}"
        if purok or landmark:
            detail = [part for part in (purok, landmark) if part]
            attempts.append(_compose_query((*detail, barangay_text, *tail)))
        if purok and landmark:
            attempts.append(
                _compose_query((landmark, purok, barangay_text, *tail))
            )
        if purok:
            attempts.append(_compose_query((purok, barangay_text, *tail)))
        if landmark:
            attempts.append(_compose_query((landmark, barangay_text, *tail)))
        attempts.append(_compose_query((barangay_text, *tail)))
    else:
        if purok or landmark:
            detail = [part for part in (purok, landmark) if part]
            attempts.append(_compose_query((*detail, *tail)))
        if purok and landmark:
            attempts.append(_compose_query((landmark, purok, *tail)))
        if municipality:
            attempts.append(
                _compose_query((municipality, province, 'Philippines'))
            )
        if province:
            attempts.append(_compose_query((province, 'Philippines')))

    if legacy_address:
        attempts.append(legacy_address)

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

    if buyer.latitude is not None or buyer.longitude is not None:
        buyer.latitude = None
        buyer.longitude = None
        buyer.location_source = 'AUTO'
        buyer.save(update_fields=['latitude', 'longitude', 'location_source'])

    print(f"Failed to geocode {buyer.name}")
    return None
