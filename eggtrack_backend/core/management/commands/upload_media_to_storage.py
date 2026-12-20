import hashlib
import mimetypes
from pathlib import Path

from django.conf import settings
from django.core.files.storage import default_storage
from django.core.management.base import BaseCommand, CommandError

MEDIA_DIRECTORIES = ('delivery_proofs', 'avatars', 'signatures')
CACHE_CONTROL = 'private, max-age=31536000, immutable'


def sha256_file(path):
    digest = hashlib.sha256()
    with open(path, 'rb') as file_handle:
        for chunk in iter(lambda: file_handle.read(1024 * 1024), b''):
            digest.update(chunk)
    return digest.hexdigest()


def sha256_storage(storage, name):
    digest = hashlib.sha256()
    with storage.open(name, 'rb') as file_handle:
        for chunk in iter(lambda: file_handle.read(1024 * 1024), b''):
            digest.update(chunk)
    return digest.hexdigest()


def iter_local_media():
    base_dir = Path(settings.BASE_DIR)
    media_root = Path(settings.MEDIA_ROOT)
    seen_roots = set()
    files_by_key = {}

    for directory in MEDIA_DIRECTORIES:
        for root in (media_root / directory, base_dir / directory):
            if not root.is_dir():
                continue
            resolved_root = root.resolve()
            if resolved_root in seen_roots:
                continue
            seen_roots.add(resolved_root)
            for file_path in sorted(root.rglob('*')):
                if not file_path.is_file():
                    continue
                relative_path = file_path.relative_to(root).as_posix()
                key = f'{directory}/{relative_path}'
                files_by_key.setdefault(key, file_path)

    for key in sorted(files_by_key):
        yield key, files_by_key[key]


class Command(BaseCommand):
    help = (
        'Upload local EggTrack media to the configured remote storage '
        'without deleting local files.'
    )

    def add_arguments(self, parser):
        parser.add_argument(
            '--dry-run',
            action='store_true',
            help='List files that would be uploaded without uploading them.',
        )

    def handle(self, *args, **options):
        if not getattr(settings, 'USE_S3_MEDIA', False):
            raise CommandError(
                'Remote media storage is not enabled. Set USE_S3_MEDIA=True.'
            )
        if not hasattr(default_storage, 'bucket'):
            raise CommandError(
                'Configured default storage does not support direct key uploads.'
            )

        dry_run = options['dry_run']
        media_files = list(iter_local_media())
        if not media_files:
            self.stdout.write(self.style.WARNING('No local media files found.'))
            return

        uploaded = 0
        skipped = 0

        for key, local_path in media_files:
            local_hash = sha256_file(local_path)
            if dry_run:
                self.stdout.write(
                    f'UPLOAD {key} ({local_path.stat().st_size} bytes)'
                )
                continue

            if default_storage.exists(key):
                remote_hash = sha256_storage(default_storage, key)
                if remote_hash == local_hash:
                    skipped += 1
                    self.stdout.write(f'SKIP {key}')
                    continue

            content_type = (
                mimetypes.guess_type(key)[0] or 'application/octet-stream'
            )
            default_storage.bucket.Object(key).upload_file(
                str(local_path),
                ExtraArgs={
                    'ContentType': content_type,
                    'CacheControl': CACHE_CONTROL,
                },
            )

            remote_hash = sha256_storage(default_storage, key)
            if remote_hash != local_hash:
                raise CommandError(
                    f'Checksum mismatch after upload for {key}.'
                )

            uploaded += 1
            self.stdout.write(f'UPLOADED {key}')

        if dry_run:
            self.stdout.write(
                self.style.SUCCESS(
                    f'Dry run complete: {len(media_files)} file(s) inspected.'
                )
            )
        else:
            self.stdout.write(
                self.style.SUCCESS(
                    f'Media upload complete: {uploaded} uploaded, {skipped} skipped.'
                )
            )
