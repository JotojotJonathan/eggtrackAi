"""
CSV export views for all major models.
"""
import csv
import io
import json
import shutil
import zipfile
from botocore.exceptions import ClientError
from django.contrib.auth import get_user_model
from django.core import serializers as django_serializers
from django.core.files.storage import default_storage
from django.http import HttpResponse, JsonResponse
from rest_framework.decorators import api_view, permission_classes
from .media_service import MEDIA_STORAGE_ERRORS
from .models import (
    Order, Buyer, Production, ProductionSizeCount, Payment, Delivery,
    Inventory, InventoryItem, StockLog, Alert, AIForecast, EggPrice,
    Notification, DeliveryRating, UserProfile,
)
from .views import IsAdminRole
from django.utils import timezone


def csv_response(filename, headers, rows):
    """Helper to build CSV response"""
    response = HttpResponse(content_type='text/csv')
    response['Content-Disposition'] = f'attachment; filename="{filename}"'
    writer = csv.writer(response)
    writer.writerow(headers)
    for row in rows:
        writer.writerow(row)
    return response


def _csv_bytes(headers, rows):
    buffer = io.StringIO()
    writer = csv.writer(buffer)
    writer.writerow(headers)
    for row in rows:
        writer.writerow(row)
    return buffer.getvalue().encode('utf-8')


BACKUP_CSV_NAMES = {
    'buyer': 'buyers',
    'production': 'production',
    'productionsizecount': 'production_size_counts',
    'order': 'orders',
    'payment': 'payments',
    'delivery': 'deliveries',
    'alert': 'alerts',
    'aiforecast': 'forecasts',
    'userprofile': 'user_profiles',
    'inventory': 'inventory',
    'inventoryitem': 'inventory_items',
    'eggprice': 'egg_prices',
    'stocklog': 'stock_logs',
    'notification': 'notifications',
    'deliveryrating': 'ratings',
}


def _model_csv(model):
    fields = [field.name for field in model._meta.fields]
    rows = [
        [getattr(obj, field_name) for field_name in fields]
        for obj in model.objects.all()
    ]
    return _csv_bytes(fields, rows)


def _serialized_model_data(model):
    return json.loads(
        django_serializers.serialize('json', model.objects.all())
    )


def _accounts_export():
    User = get_user_model()
    accounts = []
    for user in User.objects.select_related('profile').all():
        profile = getattr(user, 'profile', None)
        accounts.append({
            'id': user.id,
            'username': user.username,
            'email': user.email,
            'first_name': user.first_name,
            'last_name': user.last_name,
            'password': user.password,
            'is_active': user.is_active,
            'is_staff': user.is_staff,
            'is_superuser': user.is_superuser,
            'date_joined': user.date_joined.isoformat() if user.date_joined else None,
            'last_login': user.last_login.isoformat() if user.last_login else None,
            'role': profile.role if profile else 'WORKER',
            'phone': profile.phone if profile else '',
            'avatar': profile.avatar.name if profile and profile.avatar else None,
        })
    return accounts


def _is_missing_storage_error(exc):
    if isinstance(exc, FileNotFoundError):
        return True
    if isinstance(exc, ClientError):
        error = exc.response.get('Error', {})
        code = str(error.get('Code', ''))
        status_code = exc.response.get('ResponseMetadata', {}).get(
            'HTTPStatusCode'
        )
        if code == 'NoSuchBucket':
            return False
        return code in ('NoSuchKey', '404', 'NotFound') or status_code == 404
    return False


def _storage_unavailable_response():
    return JsonResponse(
        {'error': 'Media storage is unavailable'},
        status=503,
    )


def _list_storage_files(storage, path=''):
    try:
        directories, files = storage.listdir(path)
    except (FileNotFoundError, ClientError) as exc:
        if _is_missing_storage_error(exc):
            return
        raise
    for name in sorted(files):
        yield f'{path}/{name}'.lstrip('/')
    for directory in sorted(directories):
        yield from _list_storage_files(
            storage,
            f'{path}/{directory}'.lstrip('/'),
        )


@api_view(['GET'])
@permission_classes([IsAdminRole])
def export_backup_zip(request):
    """Download a ZIP containing business data, media, and hashed accounts."""
    timestamp = timezone.now()
    filename = f'eggtrack_backup_{timestamp.strftime("%Y%m%d_%H%M%S")}.zip'

    business_models = [
        Buyer,
        Production,
        ProductionSizeCount,
        Order,
        Payment,
        Delivery,
        Alert,
        AIForecast,
        UserProfile,
        Inventory,
        InventoryItem,
        EggPrice,
        StockLog,
        Notification,
        DeliveryRating,
    ]
    data = {
        model.__name__.lower(): _serialized_model_data(model)
        for model in business_models
    }
    accounts = _accounts_export()

    try:
        media_files = list(_list_storage_files(default_storage))
    except MEDIA_STORAGE_ERRORS:
        return _storage_unavailable_response()

    manifest = {
        'application': 'EggTrack AI',
        'generated_at': timestamp.isoformat(),
        'format_version': 1,
        'counts': {
            BACKUP_CSV_NAMES.get(
                model._meta.model_name,
                model.__name__.lower(),
            ): model.objects.count()
            for model in business_models
        },
        'accounts_count': len(accounts),
        'media_files': [],
        'notes': (
            'Business data, uploaded media, and account records with hashed '
            'passwords. Environment files, secrets, and credentials are excluded.'
        ),
    }

    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, 'w', zipfile.ZIP_DEFLATED) as archive:
        archive.writestr('data.json', json.dumps(data, indent=2, default=str))
        archive.writestr('accounts.json', json.dumps(accounts, indent=2, default=str))
        for model in business_models:
            csv_name = BACKUP_CSV_NAMES.get(
                model._meta.model_name,
                model.__name__.lower(),
            )
            archive.writestr(
                f'csv/{csv_name}.csv',
                _model_csv(model),
            )
        included_media = []
        for relative_path in media_files:
            try:
                media_file = default_storage.open(relative_path, 'rb')
            except (FileNotFoundError, ClientError) as exc:
                if _is_missing_storage_error(exc):
                    continue
                return _storage_unavailable_response()
            except MEDIA_STORAGE_ERRORS:
                return _storage_unavailable_response()
            try:
                with media_file:
                    with archive.open(
                        f'media/{relative_path}',
                        'w',
                    ) as archive_file:
                        shutil.copyfileobj(media_file, archive_file)
            except (FileNotFoundError, ClientError) as exc:
                if _is_missing_storage_error(exc):
                    continue
                return _storage_unavailable_response()
            except MEDIA_STORAGE_ERRORS:
                return _storage_unavailable_response()
            included_media.append(relative_path)

        manifest['media_files'] = included_media
        archive.writestr('manifest.json', json.dumps(manifest, indent=2, default=str))

    buffer.seek(0)
    response = HttpResponse(buffer.getvalue(), content_type='application/zip')
    response['Content-Disposition'] = f'attachment; filename="{filename}"'
    return response


@api_view(['GET'])
@permission_classes([IsAdminRole])
def export_orders_csv(request):
    """Export all orders to CSV"""
    orders = Order.objects.all().select_related('buyer')
    headers = [
        'Order ID', 'Buyer Name', 'Buyer Email', 'Buyer Phone',
        'Order Date', 'Delivery Date', 'Quantity', 'Price/Egg',
        'Total Amount', 'Status', 'Payment Status', 'Payment Method',
        'Amount Paid', 'Notes',
    ]
    rows = [
        [
            o.id, o.buyer.name, o.buyer.email, o.buyer.phone,
            o.order_date, o.delivery_date, o.quantity, o.price_per_egg,
            o.total_amount, o.status, o.payment_status, o.payment_method,
            o.amount_paid, o.notes,
        ]
        for o in orders
    ]
    filename = f'orders_{timezone.now().strftime("%Y%m%d_%H%M%S")}.csv'
    return csv_response(filename, headers, rows)


@api_view(['GET'])
@permission_classes([IsAdminRole])
def export_buyers_csv(request):
    """Export all buyers to CSV"""
    buyers = Buyer.objects.all()
    headers = [
        'ID', 'Name', 'Email', 'Phone',
        'Province', 'Municipality', 'Barangay', 'Purok', 'Landmark',
        'Latitude', 'Longitude', 'Active', 'Created',
    ]
    rows = [
        [
            b.id, b.name, b.email, b.phone,
            b.province, b.municipality, b.barangay, b.purok, b.landmark,
            b.latitude, b.longitude, b.is_active, b.created_at,
        ]
        for b in buyers
    ]
    filename = f'buyers_{timezone.now().strftime("%Y%m%d_%H%M%S")}.csv'
    return csv_response(filename, headers, rows)


@api_view(['GET'])
@permission_classes([IsAdminRole])
def export_production_csv(request):
    """Export production records to CSV"""
    records = Production.objects.all().order_by('-date')
    headers = [
        'ID', 'Date', 'Total Eggs', 'Good Eggs', 'Broken Eggs', 'Dirty Eggs',
        'Production Rate (%)', 'Recorded By', 'Notes', 'Created',
    ]
    rows = [
        [
            r.id, r.date, r.total_eggs, r.good_eggs, r.broken_eggs, r.dirty_eggs,
            round(r.production_rate, 2) if r.production_rate else 0,
            r.recorded_by.username if r.recorded_by else '',
            r.notes, r.created_at,
        ]
        for r in records
    ]
    filename = f'production_{timezone.now().strftime("%Y%m%d_%H%M%S")}.csv'
    return csv_response(filename, headers, rows)


@api_view(['GET'])
@permission_classes([IsAdminRole])
def export_deliveries_csv(request):
    """Export deliveries to CSV"""
    deliveries = Delivery.objects.all().select_related('order', 'order__buyer', 'delivery_staff')
    headers = [
        'Delivery ID', 'Order ID', 'Buyer', 'Address',
        'Delivery Date', 'Status', 'Staff', 'Delivered At',
        'Failure Reason', 'Notes',
    ]
    rows = [
        [
            d.id, d.order.id, d.order.buyer.name, d.order.buyer.full_address,
            d.delivery_date, d.status,
            d.delivery_staff.username if d.delivery_staff else 'Unassigned',
            d.delivered_at, d.failure_reason or '', d.notes,
        ]
        for d in deliveries
    ]
    filename = f'deliveries_{timezone.now().strftime("%Y%m%d_%H%M%S")}.csv'
    return csv_response(filename, headers, rows)


@api_view(['GET'])
@permission_classes([IsAdminRole])
def export_inventory_csv(request):
    """Export inventory history to CSV"""
    inventory = Inventory.objects.all().order_by('-date')
    headers = [
        'Date', 'Available', 'Reserved', 'Sold', 'Spoiled',
        'Total', 'Notes', 'Last Updated',
    ]
    rows = [
        [
            i.date, i.available_eggs, i.reserved_eggs, i.sold_eggs,
            i.spoiled_eggs, i.total_eggs, i.notes, i.updated_at,
        ]
        for i in inventory
    ]
    filename = f'inventory_{timezone.now().strftime("%Y%m%d_%H%M%S")}.csv'
    return csv_response(filename, headers, rows)


@api_view(['GET'])
@permission_classes([IsAdminRole])
def export_stock_logs_csv(request):
    """Export stock logs to CSV"""
    logs = StockLog.objects.all().order_by('-created_at')[:1000]
    headers = ['ID', 'Action', 'Quantity', 'Reference', 'Notes', 'Date']
    rows = [
        [l.id, l.action, l.quantity, l.reference, l.notes, l.created_at]
        for l in logs
    ]
    filename = f'stock_logs_{timezone.now().strftime("%Y%m%d_%H%M%S")}.csv'
    return csv_response(filename, headers, rows)


@api_view(['GET'])
@permission_classes([IsAdminRole])
def export_alerts_csv(request):
    """Export alerts to CSV"""
    alerts = Alert.objects.all().order_by('-created_at')
    headers = ['ID', 'Type', 'Severity', 'Title', 'Message', 'Is Read', 'Created']
    rows = [
        [a.id, a.alert_type, a.severity, a.title, a.message, a.is_read, a.created_at]
        for a in alerts
    ]
    filename = f'alerts_{timezone.now().strftime("%Y%m%d_%H%M%S")}.csv'
    return csv_response(filename, headers, rows)