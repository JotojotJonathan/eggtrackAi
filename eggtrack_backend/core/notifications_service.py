"""
Notification service — handles in-app and email notifications.
"""
from django.core.mail import send_mail
from django.conf import settings
from django.contrib.auth.models import User
from .models import Notification


def notify_user(user, notif_type, title, message, link=''):
    """Create an in-app notification for a user"""
    return Notification.objects.create(
        user=user,
        notification_type=notif_type,
        title=title,
        message=message,
        link=link,
    )


def notify_role(role, notif_type, title, message, link=''):
    """Send notification to all users with a specific role"""
    from .models import UserProfile
    users = User.objects.filter(profile__role=role)
    notifications = []
    for user in users:
        notifications.append(Notification(
            user=user,
            notification_type=notif_type,
            title=title,
            message=message,
            link=link,
        ))
    return Notification.objects.bulk_create(notifications)


def send_email_notification(to_email, subject, message):
    """Send email notification (if email configured)"""
    try:
        send_mail(
            subject=subject,
            message=message,
            from_email=settings.DEFAULT_FROM_EMAIL if hasattr(settings, 'DEFAULT_FROM_EMAIL') else 'noreply@eggtrack.com',
            recipient_list=[to_email],
            fail_silently=True,
        )
        return True
    except Exception as e:
        print(f"Email error: {e}")
        return False


# ============================================================
# EVENT HANDLERS
# ============================================================

def _buyer_user(order):
    buyer = order.buyer
    if getattr(buyer, 'user_id', None):
        return buyer.user
    if buyer.email:
        return User.objects.filter(email__iexact=buyer.email).first()
    return None


def _order_qty_text(order):
    eggs = order.quantity_eggs or (
        order.quantity * 30 if getattr(order, 'is_tray', False) else order.quantity
    )
    return f'{eggs} eggs'


def on_order_placed(order):
    """Triggered when buyer places a new order"""
    qty_text = _order_qty_text(order)
    # Notify all admins
    notify_role(
        'ADMIN',
        'ORDER_PLACED',
        f'New Order #{order.id}',
        f'{order.buyer.name} placed an order for {qty_text} (₱{order.total_amount}).',
        link='/admin/orders',
    )

    # Notify delivery staff (if auto-assigned)
    notify_role(
        'DELIVERY',
        'ORDER_PLACED',
        f'New Order #{order.id}',
        f'Prepare for delivery on {order.delivery_date}.',
        link='/delivery',
    )

    buyer_user = _buyer_user(order)
    if buyer_user:
        notify_user(
            buyer_user,
            'ORDER_PLACED',
            f'Order #{order.id} Placed',
            f'Your order for {qty_text} (₱{order.total_amount}) was received and is pending approval.',
            link='/tracking',
        )


def on_order_approved(order):
    """Triggered when admin approves order"""
    qty_text = _order_qty_text(order)
    if order.buyer.email:
        send_email_notification(
            order.buyer.email,
            f'Order #{order.id} Approved',
            f'Hi {order.buyer.name},\n\n'
            f'Your order for {qty_text} (₱{order.total_amount}) has been approved.\n'
            f'Expected delivery: {order.delivery_date}.\n\n'
            f'Thank you!\nEggTrack AI',
        )

    buyer_user = _buyer_user(order)
    if buyer_user:
        notify_user(
            buyer_user,
            'ORDER_APPROVED',
            f'Order #{order.id} Approved',
            f'Your order for {qty_text} has been approved. Expected delivery: {order.delivery_date}.',
            link='/tracking',
        )

    # Notify delivery staff
    notify_role(
        'DELIVERY',
        'DELIVERY_ASSIGNED',
        f'Order #{order.id} Ready for Delivery',
        f'Deliver {qty_text} to {order.buyer.name} on {order.delivery_date}.',
        link='/delivery',
    )


def on_order_rejected(order):
    """Triggered when order is rejected"""
    qty_text = _order_qty_text(order)
    reason = (order.cancellation_reason or '').strip()
    reason_text = f' Reason: {reason}' if reason else ''
    if order.buyer.email:
        send_email_notification(
            order.buyer.email,
            f'Order #{order.id} Cancelled',
            f'Hi {order.buyer.name},\n\n'
            f'Unfortunately, your order for {qty_text} has been cancelled.{reason_text}\n'
            f'Please contact us for more information.\n\n'
            f'EggTrack AI',
        )

    buyer_user = _buyer_user(order)
    if buyer_user:
        notify_user(
            buyer_user,
            'ORDER_REJECTED',
            f'Order #{order.id} Cancelled',
            f'Your order for {qty_text} has been cancelled.{reason_text}',
            link='/tracking',
        )


def on_order_delivered(order):
    """Triggered when delivery is completed"""
    qty_text = _order_qty_text(order)
    if order.buyer.email:
        send_email_notification(
            order.buyer.email,
            f'Order #{order.id} Delivered',
            f'Hi {order.buyer.name},\n\n'
            f'Your order of {qty_text} has been delivered successfully.\n'
            f'Thank you for your business!\n\n'
            f'EggTrack AI',
        )

    buyer_user = _buyer_user(order)
    if buyer_user:
        notify_user(
            buyer_user,
            'ORDER_DELIVERED',
            f'Order #{order.id} Delivered',
            f'Your order of {qty_text} has been delivered successfully. Thank you!',
            link='/tracking',
        )


def on_low_stock(available, threshold):
    """Triggered when stock is low"""
    from .alerts_service import check_low_stock
    return check_low_stock(available=available, threshold=threshold)
