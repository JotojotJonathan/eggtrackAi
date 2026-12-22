import re


PH_PHONE_PATTERN = re.compile(r'^09\d{9}$')
PHONE_NUMBER_ERROR = 'Invalid phone number: must be exactly 11 digits and start with 09'


def normalize_phone_number(value):
    return str(value or '').strip()


def is_valid_phone_number(value):
    return bool(PH_PHONE_PATTERN.fullmatch(normalize_phone_number(value)))
