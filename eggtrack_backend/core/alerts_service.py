from django.db.models import Sum
from django.utils import timezone

from .models import Alert, Inventory, Notification
from .notifications_service import notify_role

LOW_STOCK_THRESHOLD = 100


def notify_alert_admins(alert, link=None):
    valid_types = {choice[0] for choice in Notification.NOTIF_TYPES}
    notif_type = alert.alert_type if alert.alert_type in valid_types else 'SYSTEM'
    if link is None:
        link = '/admin/inventory' if alert.alert_type == 'LOW_STOCK' else '/admin/alerts'
    return notify_role(
        'ADMIN',
        notif_type,
        alert.title,
        alert.message,
        link=link,
    )


def create_alert(alert_type, severity, title, message, related_production=None,
                 related_order=None, link=None):
    alert = Alert.objects.create(
        alert_type=alert_type,
        severity=severity,
        title=title,
        message=message,
        related_production=related_production,
        related_order=related_order,
    )
    notify_alert_admins(alert, link=link)
    return alert


def check_low_stock(available=None, threshold=LOW_STOCK_THRESHOLD):
    if available is None:
        available = Inventory.objects.aggregate(
            total=Sum('available_eggs')
        )['total'] or 0
    available = int(available or 0)
    if available >= threshold:
        return {'detected': False, 'available': available, 'threshold': threshold}

    today = timezone.localdate()
    if Alert.objects.filter(
        alert_type='LOW_STOCK',
        created_at__date=today,
    ).exists():
        return {
            'detected': False,
            'available': available,
            'threshold': threshold,
            'already_alerted': True,
        }

    create_alert(
        alert_type='LOW_STOCK',
        severity='WARNING',
        title='Low Stock Alert',
        message=(
            f'Only {available} eggs remaining in inventory '
            f'(threshold: {threshold}). Consider increasing production '
            f'or limiting new orders.'
        ),
        link='/admin/inventory',
    )
    return {'detected': True, 'available': available, 'threshold': threshold}
