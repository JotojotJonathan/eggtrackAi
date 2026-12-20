from botocore.exceptions import BotoCoreError, ClientError
from django.core.files.storage import default_storage


MEDIA_STORAGE_ERRORS = (
    FileNotFoundError,
    OSError,
    ValueError,
    BotoCoreError,
    ClientError,
)


def signed_media_url(file_field, *, check_exists=False):
    if not file_field:
        return None

    name = getattr(file_field, 'name', '') or ''
    if not name:
        return None

    storage = getattr(file_field, 'storage', default_storage)
    try:
        if check_exists and not storage.exists(name):
            return None
        return storage.url(name)
    except MEDIA_STORAGE_ERRORS:
        return None


def delete_media_file(file_field):
    if not file_field:
        return True

    try:
        file_field.delete(save=False)
        return True
    except MEDIA_STORAGE_ERRORS:
        return False
