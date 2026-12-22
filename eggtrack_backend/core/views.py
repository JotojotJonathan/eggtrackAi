from decimal import Decimal, InvalidOperation
import math
import os
import re
import threading

from rest_framework import viewsets, permissions, status
from rest_framework.decorators import action, api_view, permission_classes
from rest_framework.response import Response
from rest_framework.exceptions import PermissionDenied
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError
from django.core.validators import validate_email
from django.db import IntegrityError, transaction
from django.db.models import Q
from django.shortcuts import get_object_or_404
from django.http import Http404
from django.utils import timezone
from django.utils.dateparse import parse_date, parse_datetime
from datetime import datetime, timedelta
import time

from .models import (
    AppearanceSettings, Buyer, Production, Order, Delivery, Alert, AIForecast,
    UserProfile, Inventory, InventoryItem, EggPrice, Payment,
    StockLog, Notification, DeliveryRating, EGG_SIZE_CHOICES,
)
from .serializers import (
    AppearanceSettingsSerializer,
    BuyerSerializer,
    ProductionSerializer,
    OrderSerializer,
    DeliverySerializer,
    AlertSerializer,
    AIForecastSerializer,
    UserSerializer,
    CustomTokenObtainPairSerializer,
    DeliveryRatingSerializer,
    InventoryItemSerializer,
    StockLogSerializer,
    EggPriceSerializer,
    PaymentSerializer,
)

from django.contrib.auth.models import User

from rest_framework_simplejwt.views import TokenObtainPairView
from rest_framework.permissions import AllowAny, IsAuthenticated

from . import ai_engine
from .alerts_service import check_low_stock
from .media_service import (
    MEDIA_STORAGE_ERRORS,
    delete_media_file,
    signed_media_url,
)
from .validators import (
    PHONE_NUMBER_ERROR,
    is_valid_phone_number,
    normalize_phone_number,
)

# Inventory service imports
from .inventory_service import (
    add_production_to_inventory,
    reserve_eggs_for_order,
    release_reserved_eggs,
    mark_as_delivered as inventory_mark_delivered,
    get_current_stock,
    get_production_contribution,
    sync_production_inventory,
    remove_production_from_inventory,
    adjust_inventory as adjust_inventory_stock,
)

# Payment service imports
from .payment_service import (
    record_payment,
    update_payment,
    delete_payment,
)

# Notification service imports
from .notifications_service import (
    on_order_placed,
    on_order_approved,
    on_order_rejected,
    on_order_delivered,
    notify_user,
    notify_role,
)


def _safe_overcommitment_check():
    try:
        ai_engine.check_order_overcommitment()
    except Exception as e:
        print(f"Overcommitment check error: {e}")


def _safe_low_stock_check():
    try:
        check_low_stock()
    except Exception as e:
        print(f"Low stock check error: {e}")


def user_is_admin(user):
    """Return True for authenticated admins/superusers"""
    return bool(
        user
        and user.is_authenticated
        and (
            user.is_superuser
            or (hasattr(user, 'profile') and user.profile.role == 'ADMIN')
        )
    )


def _get_user_buyer(user):
    linked = getattr(user, 'buyer_profile', None)
    if linked is not None:
        return linked
    if not user or not user.is_authenticated or not user.email:
        return None
    return Buyer.objects.filter(
        Q(user=user) | Q(email__iexact=user.email)
    ).first()


def _parse_buyer_coordinates(data):
    try:
        latitude = float(data.get('latitude'))
        longitude = float(data.get('longitude'))
    except (TypeError, ValueError):
        raise ValueError('Valid latitude and longitude are required')

    if (
        not math.isfinite(latitude)
        or not math.isfinite(longitude)
        or not -90 <= latitude <= 90
        or not -180 <= longitude <= 180
    ):
        raise ValueError(
            'Latitude must be -90 to 90 and longitude -180 to 180'
        )
    return latitude, longitude


def _buyer_profile_data(buyer):
    return {
        'id': buyer.id,
        'name': buyer.name,
        'email': buyer.email,
        'phone': buyer.phone,
        'province': buyer.province,
        'municipality': buyer.municipality,
        'barangay': buyer.barangay,
        'purok': buyer.purok,
        'landmark': buyer.landmark,
        'full_address': buyer.full_address,
        'latitude': buyer.latitude,
        'longitude': buyer.longitude,
        'location_source': buyer.location_source,
    }


class IsAdminRole(permissions.BasePermission):
    message = 'Admin access required'

    def has_permission(self, request, view):
        return user_is_admin(request.user)


def user_can_view_order(user, order):
    """Admins or the buyer who owns the order can view its payments"""
    if user_is_admin(user):
        return True
    if not user or not user.is_authenticated:
        return False
    if (
        hasattr(user, 'buyer_profile')
        and user.buyer_profile
        and user.buyer_profile.id == order.buyer_id
    ):
        return True
    return bool(
        user.email
        and order.buyer.email
        and user.email.lower() == order.buyer.email.lower()
    )


# ============================================================
# BUYER
# ============================================================

from .geocode import geocode_buyer


class BuyerViewSet(viewsets.ModelViewSet):
    queryset = Buyer.objects.all()
    serializer_class = BuyerSerializer
    permission_classes = [IsAdminRole]

    def perform_create(self, serializer):
        """Auto-geocode when creating a buyer"""
        buyer = serializer.save()
        try:
            geocode_buyer(buyer)
        except Exception as e:
            print(f"Geocode error: {e}")

    def perform_update(self, serializer):
        """Re-geocode when structured address changes"""
        address_fields = ('province', 'municipality', 'barangay', 'purok', 'landmark', 'address')
        instance = serializer.instance
        address_changed = any(
            field in serializer.validated_data
            and str(serializer.validated_data.get(field) or '').strip()
            != str(getattr(instance, field) or '').strip()
            for field in address_fields
        )
        buyer = serializer.save()
        if address_changed:
            buyer.latitude = None
            buyer.longitude = None
            buyer.location_source = 'AUTO'
            buyer.save(update_fields=['latitude', 'longitude', 'location_source'])
            try:
                geocode_buyer(buyer)
            except Exception as e:
                print(f"Geocode error: {e}")
        elif (
            (buyer.latitude is None or buyer.longitude is None)
            and buyer.location_source != 'MANUAL'
        ):
            try:
                geocode_buyer(buyer)
            except Exception as e:
                print(f"Geocode error: {e}")

    @action(detail=True, methods=['post'])
    def set_location(self, request, pk=None):
        """Set an exact manually pinned location for a buyer"""
        buyer = get_object_or_404(Buyer, pk=pk)
        try:
            latitude, longitude = _parse_buyer_coordinates(request.data)
        except ValueError as e:
            return Response({'error': str(e)}, status=400)

        buyer.latitude = latitude
        buyer.longitude = longitude
        buyer.location_source = 'MANUAL'
        buyer.save(update_fields=['latitude', 'longitude', 'location_source'])
        return Response({
            'status': 'Location pinned',
            'id': buyer.id,
            'latitude': buyer.latitude,
            'longitude': buyer.longitude,
            'location_source': buyer.location_source,
        })

    @action(detail=False, methods=['post'])
    def geocode_all(self, request):
        """Bulk geocode buyers without coordinates, or force auto locations"""
        force_value = request.data.get('force', request.query_params.get('force'))
        force = str(force_value).lower() in ('1', 'true', 'yes')
        if force:
            buyers = Buyer.objects.filter(location_source='AUTO')
        else:
            buyers = Buyer.objects.filter(
                Q(latitude__isnull=True) | Q(longitude__isnull=True)
            ).exclude(location_source='MANUAL')
        buyer_list = list(buyers)
        count = 0
        for index, buyer in enumerate(buyer_list):
            if geocode_buyer(buyer, force=force):
                count += 1
            if index < len(buyer_list) - 1:
                time.sleep(1)
        return Response({'geocoded': count, 'total': len(buyer_list)})


# ============================================================
# PRODUCTION
# ============================================================

class ProductionViewSet(viewsets.ModelViewSet):
    queryset = Production.objects.prefetch_related('size_counts')
    serializer_class = ProductionSerializer
    permission_classes = [IsAuthenticated]

    def perform_create(self, serializer):
        production = serializer.save()

        # Auto-update inventory
        try:
            add_production_to_inventory(production)
        except Exception as e:
            print(f"Inventory error: {e}")

        # Auto-generate forecast
        try:
            ai_engine.generate_daily_forecast()
        except Exception as e:
            print(f"Forecast error: {e}")

        # Check for anomalies
        try:
            result = ai_engine.detect_anomaly()
            if result and result.get('detected'):
                print(f"Anomaly detected: {result}")
        except Exception as e:
            print(f"Anomaly error: {e}")

    def perform_update(self, serializer):
        instance = serializer.instance
        has_size_counts = instance.size_counts.exists()
        needs_sync = (
            'size_counts' in serializer.validated_data
            or (has_size_counts and 'date' in serializer.validated_data)
        )
        old_contribution = (
            get_production_contribution(instance) if needs_sync else None
        )
        old_date = instance.date

        with transaction.atomic():
            production = serializer.save()
            if needs_sync:
                sync_production_inventory(
                    production,
                    old_contribution=old_contribution,
                    old_date=old_date,
                )

    def destroy(self, request, *args, **kwargs):
        production = self.get_object()

        if production.size_counts.exists():
            try:
                with transaction.atomic():
                    remove_production_from_inventory(production)
                    production.delete()
            except ValueError as e:
                return Response({'error': str(e)}, status=400)
            return Response(status=204)

        production.delete()
        return Response(status=204)

    @action(detail=False, methods=['get'])
    def today(self, request):
        today = timezone.now().date()
        production = Production.objects.filter(
            date=today
        ).order_by('-created_at').first()

        if not production:
            return Response(
                {'detail': 'No production recorded today'},
                status=404
            )

        serializer = self.get_serializer(production)
        return Response(serializer.data)

    @action(detail=False, methods=['get'])
    def last_7_days(self, request):
        end_date = timezone.now().date()
        start_date = end_date - timedelta(days=7)

        productions = Production.objects.filter(
            date__range=[start_date, end_date]
        )
        serializer = self.get_serializer(productions, many=True)
        return Response(serializer.data)


# ============================================================
# ORDER
# ============================================================

class OrderViewSet(viewsets.ModelViewSet):
    queryset = Order.objects.select_related('buyer').prefetch_related('payments')
    serializer_class = OrderSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        queryset = super().get_queryset()
        user = self.request.user
        if user_is_admin(user):
            return queryset
        if getattr(getattr(user, 'profile', None), 'role', None) == 'BUYER':
            return queryset.filter(
                Q(buyer__user=user) | Q(buyer__email__iexact=user.email)
            )
        return queryset.none()

    def perform_create(self, serializer):
        user = self.request.user
        if getattr(getattr(user, 'profile', None), 'role', None) == 'BUYER':
            buyer = serializer.validated_data.get('buyer')
            owns_buyer = bool(
                buyer and (
                    buyer.user_id == user.id
                    or (buyer.email and user.email and buyer.email.lower() == user.email.lower())
                )
            )
            if not owns_buyer:
                raise PermissionDenied('You can only place orders for your own buyer profile')
        order = serializer.save()
        # Notify admins & delivery staff
        try:
            on_order_placed(order)
        except Exception as e:
            print(f"Notification error: {e}")
        _safe_overcommitment_check()

    @action(detail=False, methods=['get'])
    def pending(self, request):
        orders = self.get_queryset().filter(status='PENDING')
        serializer = self.get_serializer(orders, many=True)
        return Response(serializer.data)

    @action(detail=True, methods=['post'], permission_classes=[IsAdminRole])
    def approve(self, request, pk=None):
        """Approve order AND create delivery record atomically"""
        try:
            with transaction.atomic():
                order = get_object_or_404(
                    Order.objects.select_for_update().select_related('buyer'),
                    pk=pk,
                )

                if order.status != 'PENDING':
                    return Response(
                        {'error': 'Only pending orders can be approved'},
                        status=400
                    )

                if not reserve_eggs_for_order(order):
                    transaction.set_rollback(True)
                    return Response(
                        {'error': 'Not enough eggs in inventory to fulfill this order'},
                        status=400
                    )

                order.status = 'APPROVED'
                order.save()

                if not Delivery.objects.filter(order=order).exists():
                    delivery_dt = timezone.make_aware(
                        datetime.combine(order.delivery_date, datetime.min.time()),
                        timezone.get_current_timezone(),
                    )
                    Delivery.objects.create(
                        order=order,
                        delivery_date=delivery_dt,
                        status='PENDING',
                    )

                try:
                    on_order_approved(order)
                except Exception as e:
                    print(f"Notification error: {e}")

            _safe_low_stock_check()
            _safe_overcommitment_check()
            return Response({'status': 'Order approved, eggs reserved'})
        except Http404:
            raise
        except Exception as e:
            return Response({'error': str(e)}, status=400)

    @action(detail=True, methods=['post'], permission_classes=[IsAdminRole])
    def reject(self, request, pk=None):
        try:
            with transaction.atomic():
                order = get_object_or_404(
                    Order.objects.select_for_update().select_related('buyer'),
                    pk=pk,
                )

                if order.status in ('COMPLETED', 'CANCELLED'):
                    return Response(
                        {'error': 'Completed or cancelled orders cannot be rejected'},
                        status=400
                    )

                reason = str(
                    request.data.get('cancellation_reason')
                    or request.data.get('reason')
                    or ''
                ).strip()
                if not reason:
                    return Response(
                        {'error': 'Cancellation reason is required'},
                        status=400
                    )

                old_status = order.status
                order.status = 'CANCELLED'
                order.cancellation_reason = reason
                order.cancelled_at = timezone.now()
                order.cancelled_by = request.user
                order.save()

                if old_status in ('APPROVED', 'IN_DELIVERY'):
                    release_reserved_eggs(order)

                order.deliveries.filter(
                    status__in=['PENDING', 'IN_TRANSIT']
                ).update(
                    status='FAILED',
                    failure_reason=f'Order cancelled: {reason}',
                    updated_at=timezone.now(),
                )

                try:
                    on_order_rejected(order)
                except Exception as e:
                    print(f"Notification error: {e}")

            _safe_overcommitment_check()
            return Response({
                'status': 'Order cancelled',
                'cancellation_reason': reason,
            })
        except Http404:
            raise
        except Exception as e:
            return Response({'error': str(e)}, status=400)

    @action(detail=True, methods=['post'], permission_classes=[IsAdminRole])
    def update_payment(self, request, pk=None):
        """Update payment method/reference and add a ledger payment for increases."""
        try:
            with transaction.atomic():
                order = get_object_or_404(Order.objects.select_for_update(), pk=pk)
                method = request.data.get('payment_method', order.payment_method)
                if method not in dict(Order.PAYMENT_METHODS):
                    return Response({'error': 'Invalid payment method'}, status=400)

                try:
                    new_amount = Decimal(str(request.data.get('amount_paid', order.amount_paid)))
                except (InvalidOperation, TypeError, ValueError):
                    return Response({'error': 'Invalid amount_paid'}, status=400)

                if not new_amount.is_finite() or new_amount < 0:
                    return Response({'error': 'Invalid amount_paid'}, status=400)

                delta = new_amount - Decimal(str(order.amount_paid or 0))
                if delta < 0:
                    return Response(
                        {'error': 'Use the payment ledger to adjust payments downward'},
                        status=400,
                    )
                if new_amount > Decimal(str(order.total_amount or 0)):
                    return Response(
                        {'error': 'Payments cannot exceed the order total'},
                        status=400,
                    )

                order.payment_method = method
                order.payment_reference = request.data.get(
                    'payment_reference', order.payment_reference
                )
                order.save(update_fields=['payment_method', 'payment_reference'])

                if delta > 0:
                    record_payment(
                        order,
                        amount=delta,
                        method=method,
                        reference=order.payment_reference,
                        recorded_by=request.user,
                    )
                else:
                    from .payment_service import recalculate_order_payment
                    recalculate_order_payment(order)

            return Response({
                'status': 'Payment updated',
                'amount_paid': str(order.amount_paid),
                'payment_status': order.payment_status,
            })
        except ValueError as e:
            return Response({'error': str(e)}, status=400)
        except Exception as e:
            return Response({'error': str(e)}, status=400)


def _parse_paid_at(value):
    if not value:
        return None
    parsed = parse_datetime(str(value))
    if parsed is None:
        raise ValueError('Invalid paid_at value')
    if timezone.is_naive(parsed):
        parsed = timezone.make_aware(parsed)
    return parsed


@api_view(['GET', 'POST'])
@permission_classes([IsAuthenticated])
def order_payments(request, order_id):
    """List or record payments for an order"""
    order = get_object_or_404(Order, pk=order_id)

    if request.method == 'GET':
        if not user_can_view_order(request.user, order):
            return Response({'error': 'Not allowed'}, status=403)
        payments = order.payments.all()
        return Response(PaymentSerializer(payments, many=True).data)

    if not user_is_admin(request.user):
        return Response({'error': 'Admin access required'}, status=403)

    amount = request.data.get('amount')
    if amount in (None, ''):
        return Response({'error': 'amount is required'}, status=400)

    try:
        paid_at = _parse_paid_at(request.data.get('paid_at'))
        payment = record_payment(
            order,
            amount=amount,
            method=request.data.get('method') or order.payment_method,
            reference=request.data.get('reference', ''),
            proof_data=request.data.get('proof_data', ''),
            proof_text=request.data.get('proof_text', ''),
            paid_at=paid_at,
            recorded_by=request.user,
        )
    except ValueError as e:
        return Response({'error': str(e)}, status=400)

    return Response(PaymentSerializer(payment).data, status=201)


@api_view(['PATCH', 'DELETE'])
@permission_classes([IsAdminRole])
def order_payment_detail(request, order_id, payment_id):
    """Update or delete a single payment"""
    order = get_object_or_404(Order, pk=order_id)
    payment = get_object_or_404(Payment, pk=payment_id, order=order)

    if request.method == 'DELETE':
        order = delete_payment(payment)
        return Response({
            'status': 'Payment deleted',
            'amount_paid': str(order.amount_paid),
            'payment_status': order.payment_status,
        })

    fields = {}
    for field in ('amount', 'method', 'reference', 'proof_data', 'proof_text'):
        if field in request.data:
            fields[field] = request.data[field]

    if 'paid_at' in request.data:
        try:
            fields['paid_at'] = _parse_paid_at(request.data['paid_at'])
        except ValueError as e:
            return Response({'error': str(e)}, status=400)

    if not fields:
        return Response({'error': 'No payment fields to update'}, status=400)

    try:
        payment = update_payment(payment, **fields)
    except ValueError as e:
        return Response({'error': str(e)}, status=400)

    return Response(PaymentSerializer(payment).data)


# ============================================================
# DELIVERY
# ============================================================

class DeliveryViewSet(viewsets.ModelViewSet):
    queryset = Delivery.objects.select_related('order', 'order__buyer', 'delivery_staff')
    serializer_class = DeliverySerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        queryset = super().get_queryset()
        user = self.request.user
        if user_is_admin(user):
            return queryset
        if getattr(getattr(user, 'profile', None), 'role', None) == 'DELIVERY':
            return queryset.filter(delivery_staff=user)
        return queryset.none()

    @action(detail=True, methods=['post'])
    def mark_delivered(self, request, pk=None):
        """Mark as delivered with photo proof and optional payment"""
        try:
            with transaction.atomic():
                delivery = self.get_object()
                order = Order.objects.select_for_update().get(pk=delivery.order_id)

                if 'photo_proof' in request.FILES:
                    delivery.photo_proof = request.FILES['photo_proof']

                raw_amount = request.data.get('amount_paid')
                raw_method = request.data.get('payment_method')
                raw_reference = request.data.get('payment_reference')
                has_payment_fields = (
                    raw_amount not in (None, '')
                    or raw_method not in (None, '')
                    or raw_reference not in (None, '')
                )

                if has_payment_fields:
                    method = raw_method or order.payment_method
                    if method not in dict(Order.PAYMENT_METHODS):
                        raise ValueError('Invalid payment method')

                    reference = (
                        str(raw_reference).strip()
                        if raw_reference is not None
                        else order.payment_reference
                    )
                    if len(reference) > 100:
                        raise ValueError('Payment reference is too long')

                    if raw_amount in (None, ''):
                        new_amount = Decimal(str(order.amount_paid or 0))
                    else:
                        try:
                            new_amount = Decimal(str(raw_amount))
                        except (InvalidOperation, TypeError, ValueError):
                            raise ValueError('Invalid amount_paid')
                        if not new_amount.is_finite() or new_amount < 0:
                            raise ValueError('Invalid amount_paid')
                        try:
                            if new_amount != new_amount.quantize(Decimal('0.01')):
                                raise ValueError('Invalid amount_paid')
                        except InvalidOperation:
                            raise ValueError('Invalid amount_paid')

                    total_amount = Decimal(str(order.total_amount or 0))
                    if new_amount > total_amount:
                        raise ValueError('Amount paid cannot exceed the order total')

                    current_amount = Decimal(str(order.amount_paid or 0))
                    delta = new_amount - current_amount
                    if delta < 0:
                        raise ValueError(
                            'Use the payment ledger to adjust payments downward'
                        )

                    order.payment_method = method
                    order.payment_reference = reference
                    order.save(update_fields=['payment_method', 'payment_reference'])

                    if delta > 0:
                        record_payment(
                            order,
                            amount=delta,
                            method=method,
                            reference=reference,
                            recorded_by=request.user,
                        )
                    else:
                        from .payment_service import recalculate_order_payment
                        recalculate_order_payment(order)

                delivery.order = order
                delivery.mark_as_delivered()

            # Update inventory + notify buyer
            try:
                inventory_mark_delivered(delivery.order)
                on_order_delivered(delivery.order)
            except Exception as e:
                print(f"Error: {e}")

            return Response({
                'status': 'Delivery marked as delivered',
                'delivery': DeliverySerializer(delivery).data,
            })
        except ValueError as e:
            return Response({'error': str(e)}, status=400)

    @action(detail=True, methods=['post'])
    def mark_failed(self, request, pk=None):
        """Mark delivery as failed with reason"""
        delivery = self.get_object()
        reason = request.data.get('failure_reason', 'No reason provided')
        delivery.mark_as_failed(reason)
        return Response({'status': 'Delivery marked as failed'})

    @action(detail=True, methods=['post'], permission_classes=[IsAdminRole])
    def assign_staff(self, request, pk=None):
        """Assign or unassign delivery staff"""
        delivery = self.get_object()
        staff_id = request.data.get('staff_id')

        # Unassign
        if staff_id is None or staff_id == '':
            delivery.delivery_staff = None
            delivery.save()
            return Response({'status': 'Staff unassigned'})

        try:
            staff = User.objects.get(id=staff_id)
            # Check role
            if not hasattr(staff, 'profile') or staff.profile.role not in ['DELIVERY', 'ADMIN']:
                return Response(
                    {'error': 'User is not a delivery staff member'},
                    status=400
                )
            delivery.delivery_staff = staff
            delivery.save()

            # Notify assigned staff
            try:
                notify_user(
                    staff,
                    'DELIVERY_ASSIGNED',
                    'New Delivery Assigned',
                    f"You've been assigned to Order #{delivery.order.id}",
                    link='/delivery',
                )
            except Exception as e:
                print(f"Notification error: {e}")

            return Response({
                'status': 'Staff assigned',
                'staff_name': staff.username,
            })
        except User.DoesNotExist:
            return Response({'error': 'Staff not found'}, status=404)

    @action(detail=False, methods=['get'])
    def pending_deliveries(self, request):
        deliveries = self.get_queryset().filter(status__in=['PENDING', 'IN_TRANSIT'])
        serializer = self.get_serializer(deliveries, many=True)
        return Response(serializer.data)

    @action(detail=False, methods=['get'])
    def my_deliveries(self, request):
        """Get deliveries assigned to current staff"""
        if not request.user.is_authenticated:
            return Response({'error': 'Not authenticated'}, status=401)
        deliveries = self.get_queryset().filter(delivery_staff=request.user)
        serializer = self.get_serializer(deliveries, many=True)
        return Response(serializer.data)

    @action(detail=False, methods=['get'])
    def today_deliveries(self, request):
        today = timezone.now().date()
        deliveries = self.get_queryset().filter(delivery_date__date=today)
        serializer = self.get_serializer(deliveries, many=True)
        return Response(serializer.data)


# ============================================================
# DELIVERY RATING
# ============================================================

class DeliveryRatingViewSet(viewsets.ModelViewSet):
    queryset = DeliveryRating.objects.select_related('delivery', 'delivery__order')
    serializer_class = DeliveryRatingSerializer
    permission_classes = [IsAuthenticated]

    @action(detail=False, methods=['get'])
    def for_delivery(self, request):
        """Get rating for a specific delivery"""
        delivery_id = request.query_params.get('delivery_id')
        try:
            rating = DeliveryRating.objects.get(delivery_id=delivery_id)
            return Response(DeliveryRatingSerializer(rating).data)
        except DeliveryRating.DoesNotExist:
            return Response({'detail': 'No rating yet'}, status=404)

    @action(detail=False, methods=['get'])
    def summary(self, request):
        """Get average rating"""
        ratings = DeliveryRating.objects.all()
        if not ratings.exists():
            return Response({'average': 0, 'total': 0})
        avg = sum(r.rating for r in ratings) / ratings.count()
        return Response({
            'average': round(avg, 2),
            'total': ratings.count(),
        })


# ============================================================
# ALERT
# ============================================================

class AlertViewSet(viewsets.ModelViewSet):
    queryset = Alert.objects.all()
    serializer_class = AlertSerializer
    permission_classes = [IsAdminRole]

    @action(detail=False, methods=['get'])
    def unread(self, request):
        alerts = Alert.objects.filter(is_read=False)
        serializer = self.get_serializer(alerts, many=True)
        return Response(serializer.data)

    @action(detail=False, methods=['get'])
    def critical(self, request):
        alerts = Alert.objects.filter(severity='CRITICAL', is_read=False)
        serializer = self.get_serializer(alerts, many=True)
        return Response(serializer.data)

    @action(detail=True, methods=['post'])
    def mark_read(self, request, pk=None):
        alert = self.get_object()
        alert.is_read = True
        alert.save()
        return Response({'status': 'Alert marked as read'})


# ============================================================
# AI FORECAST
# ============================================================

class AIForecastViewSet(viewsets.ModelViewSet):
    queryset = AIForecast.objects.all()
    serializer_class = AIForecastSerializer
    permission_classes = [IsAuthenticated]

    @action(detail=False, methods=['post'], permission_classes=[IsAdminRole])
    def generate(self, request):
        """Generate a new forecast using AI"""
        forecast = ai_engine.generate_daily_forecast()

        if forecast:
            serializer = self.get_serializer(forecast)
            return Response(serializer.data)

        return Response(
            {'detail': 'Not enough data to forecast'},
            status=400
        )

    @action(detail=False, methods=['get'])
    def latest(self, request):
        """Get the latest forecast"""
        forecast = AIForecast.objects.order_by('-forecasted_date').first()

        if forecast:
            serializer = self.get_serializer(forecast)
            return Response(serializer.data)

        return Response(
            {'detail': 'No forecast available'},
            status=404
        )


# ============================================================
# USER
# ============================================================

class UserViewSet(viewsets.ModelViewSet):
    queryset = User.objects.select_related('profile').all()
    serializer_class = UserSerializer
    permission_classes = [IsAdminRole]

    @action(detail=False, methods=['get'])
    def workers(self, request):
        users = User.objects.filter(profile__role='WORKER')
        serializer = self.get_serializer(users, many=True)
        return Response(serializer.data)

    @action(detail=False, methods=['get'])
    def delivery_staff(self, request):
        """Get all delivery staff members"""
        users = User.objects.filter(profile__role='DELIVERY')
        data = [
            {'id': u.id, 'username': u.username, 'email': u.email}
            for u in users
        ]
        return Response(data)

    @action(detail=True, methods=['post'])
    def reset_password(self, request, pk=None):
        """Admin resets a user's password to a new temporary password"""
        user = self.get_object()
        new_password = str(request.data.get('new_password', ''))
        if not new_password:
            return Response({'error': 'new_password is required'}, status=400)
        try:
            validate_password(new_password, user=user)
        except ValidationError as e:
            return Response({'error': ' '.join(e.messages)}, status=400)
        user.set_password(new_password)
        user.save(update_fields=['password'])
        return Response({
            'status': 'password reset',
            'user_id': user.id,
        })

    @action(detail=False, methods=['post'], permission_classes=[IsAdminRole])
    def create_user(self, request):
        """Create a new user with role"""
        try:
            username = request.data.get('username')
            password = request.data.get('password')
            email = request.data.get('email', '')
            role = request.data.get('role', 'WORKER')

            if User.objects.filter(username=username).exists():
                return Response({'error': 'Username already exists'}, status=400)

            user = User.objects.create_user(
                username=username,
                password=password,
                email=email
            )
            UserProfile.objects.create(user=user, role=role)

            return Response({
                'id': user.id,
                'username': user.username,
                'role': role,
            })
        except Exception as e:
            return Response({'error': str(e)}, status=400)


# ============================================================
# AUTHENTICATION - JWT LOGIN
# ============================================================

class CustomTokenObtainPairView(TokenObtainPairView):
    serializer_class = CustomTokenObtainPairSerializer


# ============================================================
# CURRENT AUTHENTICATED USER
# ============================================================

@api_view(['GET', 'PATCH'])
@permission_classes([IsAuthenticated])
def get_current_user(request):
    user = request.user

    if request.method == 'PATCH':
        email = str(request.data.get('email', '')).strip().lower()
        if not email:
            return Response({'error': 'Email is required'}, status=400)
        try:
            validate_email(email)
        except ValidationError:
            return Response({'error': 'Invalid email address'}, status=400)

        if User.objects.filter(email__iexact=email).exclude(pk=user.pk).exists():
            return Response({'error': 'Email already registered'}, status=400)

        buyer = getattr(user, 'buyer_profile', None)
        if buyer and Buyer.objects.filter(email__iexact=email).exclude(pk=buyer.pk).exists():
            return Response({'error': 'Email already registered as buyer'}, status=400)

        try:
            with transaction.atomic():
                user.email = email
                user.save(update_fields=['email'])
                if buyer:
                    buyer.email = email
                    buyer.save(update_fields=['email'])
        except IntegrityError:
            return Response({'error': 'Email already registered'}, status=400)

    profile = getattr(user, 'profile', None)
    return Response({
        'id': user.id,
        'username': user.username,
        'email': user.email,
        'role': profile.role if profile else 'WORKER',
        'phone': profile.phone if profile else '',
        'avatar_url': (
            signed_media_url(profile.avatar)
            if profile and profile.avatar
            else None
        ),
    })


def _validate_avatar_file(uploaded_file):
    if uploaded_file is None:
        return 'Avatar file is required'
    if uploaded_file.size > 2 * 1024 * 1024:
        return 'Avatar must be 2MB or smaller'

    extension = os.path.splitext(str(uploaded_file.name))[1].lower()
    if extension not in ('.jpg', '.jpeg', '.png', '.webp'):
        return 'Avatar must be a JPG, PNG, or WEBP image'
    content_type = str(getattr(uploaded_file, 'content_type', '') or '').lower()
    if content_type and not content_type.startswith('image/'):
        return 'Avatar must be an image file'

    header = uploaded_file.read(16)
    uploaded_file.seek(0)
    if extension in ('.jpg', '.jpeg'):
        valid = header.startswith(b'\xff\xd8\xff')
    elif extension == '.png':
        valid = header.startswith(b'\x89PNG\r\n\x1a\n')
    else:
        valid = (
            len(header) >= 12
            and header[:4] == b'RIFF'
            and header[8:12] == b'WEBP'
        )
    if not valid:
        return 'Avatar file content does not match its image type'
    return None


@api_view(['POST', 'DELETE'])
@permission_classes([IsAuthenticated])
def user_avatar(request):
    user = request.user
    profile = getattr(user, 'profile', None)
    if profile is None:
        profile = UserProfile.objects.create(user=user, role='WORKER')

    if request.method == 'DELETE':
        if profile.avatar:
            if not delete_media_file(profile.avatar):
                return Response(
                    {'error': 'Failed to delete profile photo'},
                    status=503,
                )
            profile.avatar = None
            profile.save(update_fields=['avatar'])
        return Response({'avatar_url': None})

    uploaded_file = request.FILES.get('avatar')
    error = _validate_avatar_file(uploaded_file)
    if error:
        return Response({'error': error}, status=400)

    if profile.avatar and not delete_media_file(profile.avatar):
        return Response(
            {'error': 'Failed to replace profile photo'},
            status=503,
        )
    try:
        profile.avatar.save(uploaded_file.name, uploaded_file, save=True)
    except MEDIA_STORAGE_ERRORS:
        return Response(
            {'error': 'Failed to upload profile photo'},
            status=503,
        )

    avatar_url = signed_media_url(profile.avatar)
    if not avatar_url:
        return Response(
            {'error': 'Failed to generate profile photo URL'},
            status=503,
        )
    return Response({'avatar_url': avatar_url})


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def change_password(request):
    old_password = str(request.data.get('old_password', ''))
    new_password = str(request.data.get('new_password', ''))

    if not old_password or not new_password:
        return Response(
            {'error': 'old_password and new_password are required'},
            status=400,
        )

    if not request.user.check_password(old_password):
        return Response({'error': 'Current password is incorrect'}, status=400)

    try:
        validate_password(new_password, user=request.user)
    except ValidationError as e:
        return Response({'error': ' '.join(e.messages)}, status=400)

    request.user.set_password(new_password)
    request.user.save(update_fields=['password'])
    return Response({'status': 'password changed'})


# ============================================================
# STEP 3: AI API ENDPOINTS
# ============================================================

@api_view(['GET'])
@permission_classes([IsAdminRole])
def run_ai_tasks(request):
    """Manually trigger all AI tasks"""
    results = ai_engine.run_all_ai_tasks()
    return Response(results)


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def get_prediction(request):
    """Get tomorrow's production prediction"""
    prediction = ai_engine.predict_tomorrow_production()

    if not prediction:
        return Response({'detail': 'Not enough data'}, status=404)

    return Response(prediction)


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def check_anomaly(request):
    """Check for anomalies in production"""
    result = ai_engine.detect_anomaly()
    return Response(result)


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def check_overcommitment(request):
    """Check for order overcommitment"""
    result = ai_engine.check_order_overcommitment()
    return Response(result)


@api_view(['GET'])
@permission_classes([IsAdminRole])
def get_reports(request):
    """Get analytics data for reports"""
    end_date = timezone.now().date()
    start_date = end_date - timedelta(days=30)

    # Production trend
    productions = Production.objects.filter(
        date__range=[start_date, end_date]
    ).order_by('date')

    production_data = [
        {'date': str(p.date), 'eggs': p.total_eggs, 'good': p.good_eggs}
        for p in productions
    ]

    # Sales trend (completed orders only)
    orders = Order.objects.filter(
        order_date__range=[start_date, end_date],
        status='COMPLETED',
    ).order_by('order_date')

    sales_data = {}
    for o in orders:
        date_str = str(o.order_date)
        if date_str not in sales_data:
            sales_data[date_str] = {'date': date_str, 'orders': 0, 'revenue': 0}
        sales_data[date_str]['orders'] += 1
        sales_data[date_str]['revenue'] += float(o.total_amount)

    return Response({
        'production': production_data,
        'sales': list(sales_data.values()),
        'totals': {
            'total_eggs': sum(p['eggs'] for p in production_data),
            'total_orders': orders.count(),
            'total_revenue': float(sum(o.total_amount for o in orders)),
        }
    })


# ============================================================
# INVENTORY API ENDPOINTS
# ============================================================

@api_view(['GET'])
@permission_classes([IsAuthenticated])
def get_inventory(request):
    """Get current stock levels"""
    stock = get_current_stock()
    return Response(stock)


@api_view(['POST'])
@permission_classes([IsAdminRole])
def adjust_inventory(request):
    """Manually adjust per-size/per-grade stock (admin only)"""
    egg_size = request.data.get('egg_size')
    grade = request.data.get('grade')
    quantity = request.data.get('quantity')
    action = str(request.data.get('action', 'ADJUSTMENT')).upper()

    if egg_size not in dict(EGG_SIZE_CHOICES):
        return Response({'error': 'Invalid egg size'}, status=400)
    if grade not in ('GOOD', 'DIRTY', 'BROKEN'):
        return Response({'error': 'Invalid egg grade'}, status=400)

    try:
        quantity = int(quantity)
    except (TypeError, ValueError):
        return Response({'error': 'Invalid quantity'}, status=400)

    date_raw = request.data.get('date')
    date = parse_date(date_raw) if date_raw else None
    if date_raw and not date:
        return Response({'error': 'Invalid date'}, status=400)

    try:
        item = adjust_inventory_stock(
            egg_size=egg_size,
            grade=grade,
            quantity=quantity,
            action=action,
            date=date,
            notes=request.data.get('notes', ''),
            reference=request.data.get('reference', 'Manual adjustment'),
        )
    except ValueError as e:
        return Response({'error': str(e)}, status=400)

    _safe_low_stock_check()
    return Response(InventoryItemSerializer(item).data)


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def get_inventory_history(request):
    """Get inventory history (last 30 days)"""
    inventory = Inventory.objects.prefetch_related('items').order_by('-date')[:30]
    data = [
        {
            'date': str(i.date),
            'available': i.available_eggs,
            'reserved': i.reserved_eggs,
            'sold': i.sold_eggs,
            'spoiled': i.spoiled_eggs,
            'total_eggs': i.total_eggs,
            'items': InventoryItemSerializer(i.items.all(), many=True).data,
        }
        for i in inventory
    ]
    return Response(data)


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def get_stock_logs(request):
    """Get recent stock activity logs with optional filters"""
    logs = StockLog.objects.select_related('inventory').all()

    action_filter = request.query_params.get('action')
    if action_filter:
        logs = logs.filter(action=action_filter)

    egg_size = request.query_params.get('egg_size')
    if egg_size:
        logs = logs.filter(egg_size=egg_size)

    grade = request.query_params.get('grade')
    if grade:
        logs = logs.filter(grade=grade)

    date_from = request.query_params.get('date_from')
    if date_from:
        parsed = parse_date(date_from)
        if parsed:
            logs = logs.filter(created_at__date__gte=parsed)

    date_to = request.query_params.get('date_to')
    if date_to:
        parsed = parse_date(date_to)
        if parsed:
            logs = logs.filter(created_at__date__lte=parsed)

    search = request.query_params.get('search')
    if search:
        logs = logs.filter(
            Q(reference__icontains=search) |
            Q(notes__icontains=search) |
            Q(egg_size__icontains=search) |
            Q(grade__icontains=search)
        )

    total = logs.count()

    try:
        limit = int(request.query_params.get('limit', 50))
    except (TypeError, ValueError):
        limit = 50
    try:
        offset = int(request.query_params.get('offset', 0))
    except (TypeError, ValueError):
        offset = 0

    limit = max(1, min(limit, 200))
    offset = max(0, offset)

    logs = logs.order_by('-created_at', '-id')[offset:offset + limit]
    response = Response(StockLogSerializer(logs, many=True).data)
    response['X-Total-Count'] = str(total)
    return response


# ============================================================
# NOTIFICATIONS API ENDPOINTS
# ============================================================

@api_view(['GET'])
@permission_classes([IsAuthenticated])
def get_notifications(request):
    """Get current user's notifications"""
    notifications = Notification.objects.filter(user=request.user)[:50]
    data = [
        {
            'id': n.id,
            'type': n.notification_type,
            'title': n.title,
            'message': n.message,
            'link': n.link,
            'is_read': n.is_read,
            'created_at': n.created_at,
        }
        for n in notifications
    ]
    return Response(data)


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def get_unread_count(request):
    """Get count of unread notifications"""
    count = Notification.objects.filter(user=request.user, is_read=False).count()
    return Response({'count': count})


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def mark_notification_read(request, pk):
    """Mark a notification as read"""
    try:
        n = Notification.objects.get(id=pk, user=request.user)
        n.is_read = True
        n.save()
        return Response({'status': 'marked'})
    except Notification.DoesNotExist:
        return Response({'error': 'Not found'}, status=404)


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def mark_all_notifications_read(request):
    """Mark all notifications as read"""
    Notification.objects.filter(user=request.user, is_read=False).update(is_read=True)
    return Response({'status': 'all marked'})


# ============================================================
# BUYER SELF-REGISTRATION (NEW)
# ============================================================

def _geocode_buyer_async(buyer_id):
    def worker():
        from django.db import close_old_connections
        close_old_connections()
        try:
            buyer = Buyer.objects.get(pk=buyer_id)
            geocode_buyer(buyer)
        except Exception as e:
            print(f"Geocode error: {e}")
        finally:
            close_old_connections()

    threading.Thread(target=worker, daemon=True).start()


@api_view(['POST'])
@permission_classes([AllowAny])
def register_buyer(request):
    """Public buyer registration with full info"""
    data = request.data

    required = ['username', 'password', 'email', 'name', 'phone', 'province', 'municipality', 'barangay']
    for field in required:
        if not str(data.get(field, '')).strip():
            return Response({'error': f'{field} is required'}, status=400)

    username = str(data['username']).strip()
    email = str(data['email']).strip().lower()
    phone = normalize_phone_number(data['phone'])

    if len(username) < 3 or len(username) > 150:
        return Response({'error': 'Username must be 3-150 characters'}, status=400)
    if not re.fullmatch(r'[A-Za-z0-9_.@+-]+', username):
        return Response({'error': 'Username contains invalid characters'}, status=400)

    try:
        validate_email(email)
    except ValidationError:
        return Response({'error': 'Invalid email address'}, status=400)

    if not is_valid_phone_number(phone):
        return Response({'error': PHONE_NUMBER_ERROR}, status=400)

    try:
        validate_password(str(data['password']))
    except ValidationError as e:
        return Response({'error': ' '.join(e.messages)}, status=400)

    if User.objects.filter(username__iexact=username).exists():
        return Response({'error': 'Username already taken'}, status=400)
    if User.objects.filter(email__iexact=email).exists():
        return Response({'error': 'Email already registered'}, status=400)
    if Buyer.objects.filter(email__iexact=email).exists():
        return Response({'error': 'Email already registered as buyer'}, status=400)

    try:
        with transaction.atomic():
            user = User.objects.create_user(
                username=username,
                password=str(data['password']),
                email=email,
            )
            UserProfile.objects.create(user=user, role='BUYER')
            buyer = Buyer.objects.create(
                user=user,
                name=str(data['name']).strip(),
                email=email,
                phone=phone,
                province=str(data.get('province', '')).strip(),
                municipality=str(data.get('municipality', '')).strip(),
                barangay=str(data.get('barangay', '')).strip(),
                purok=str(data.get('purok', '')).strip(),
                landmark=str(data.get('landmark', '')).strip(),
                is_active=True,
            )
    except IntegrityError:
        return Response({'error': 'Account already exists'}, status=400)
    except Exception as e:
        return Response({'error': str(e)}, status=400)

    _geocode_buyer_async(buyer.id)

    try:
        notify_user(
            user,
            'SYSTEM',
            'Welcome to EggTrack AI!',
            f'Hi {buyer.name}! Your account is now active. Start ordering fresh eggs today!',
            link='/buyer',
        )
    except Exception as e:
        print(f"Notification error: {e}")

    return Response({
        'status': 'registered',
        'user_id': user.id,
        'buyer_id': buyer.id,
        'username': user.username,
    }, status=201)


# ============================================================
# CREATE STAFF ACCOUNT (NEW)
# ============================================================

@api_view(['POST'])
@permission_classes([IsAdminRole])
def create_staff_account(request):
    """Admin creates a worker/delivery/admin account with complete info"""
    data = request.data

    username = str(data.get('username', '')).strip()
    password = str(data.get('password', ''))
    role = str(data.get('role', '')).strip().upper()
    email = str(data.get('email', '')).strip().lower()
    name = str(data.get('name', '')).strip()
    first_name = str(data.get('first_name', '')).strip()
    last_name = str(data.get('last_name', '')).strip()
    phone = normalize_phone_number(data.get('phone', ''))

    if not username or not password or not role:
        return Response({'error': 'username, password, and role are required'}, status=400)
    if not name and not first_name and not last_name:
        return Response({'error': 'name is required'}, status=400)
    if not name:
        name = f'{first_name} {last_name}'.strip()
    if not first_name and not last_name and name:
        parts = name.split(maxsplit=1)
        first_name = parts[0]
        last_name = parts[1] if len(parts) > 1 else ''

    if role not in ['WORKER', 'DELIVERY', 'ADMIN']:
        return Response({'error': 'Invalid role'}, status=400)

    if email:
        try:
            validate_email(email)
        except ValidationError:
            return Response({'error': 'Invalid email address'}, status=400)

    if phone and not is_valid_phone_number(phone):
        return Response({'error': PHONE_NUMBER_ERROR}, status=400)

    try:
        validate_password(password)
    except ValidationError as e:
        return Response({'error': ' '.join(e.messages)}, status=400)

    if User.objects.filter(username__iexact=username).exists():
        return Response({'error': 'Username already taken'}, status=400)
    if email and User.objects.filter(email__iexact=email).exists():
        return Response({'error': 'Email already taken'}, status=400)

    try:
        with transaction.atomic():
            user = User.objects.create_user(
                username=username,
                password=password,
                email=email,
                first_name=first_name,
                last_name=last_name,
            )
            UserProfile.objects.create(
                user=user,
                role=role,
                phone=phone,
            )
        return Response({
            'status': 'created',
            'user_id': user.id,
            'username': user.username,
            'role': role,
        }, status=201)
    except IntegrityError:
        return Response({'error': 'Account already exists'}, status=400)
    except Exception as e:
        return Response({'error': str(e)}, status=400)


@api_view(['GET', 'PATCH'])
@permission_classes([IsAuthenticated])
def get_my_buyer_profile(request):
    """Get or update the buyer profile linked to the logged-in user"""
    buyer = _get_user_buyer(request.user)

    if buyer is None:
        return Response({'detail': 'No buyer profile found'}, status=404)

    if request.method == 'PATCH':
        address_fields = ('province', 'municipality', 'barangay', 'purok', 'landmark')
        if not any(field in request.data for field in address_fields):
            return Response(
                {'error': 'Provide at least one address field'},
                status=400,
            )

        values = {}
        for field in address_fields:
            raw = request.data.get(field, getattr(buyer, field))
            values[field] = str(raw or '').strip()

        for field in ('province', 'municipality', 'barangay'):
            if not values[field]:
                return Response(
                    {'error': f'{field} is required'},
                    status=400,
                )

        limits = {
            'province': 100,
            'municipality': 100,
            'barangay': 100,
            'purok': 100,
            'landmark': 200,
        }
        for field, limit in limits.items():
            if len(values[field]) > limit:
                return Response(
                    {'error': f'{field} is too long'},
                    status=400,
                )

        changed_fields = [
            field for field in address_fields
            if values[field] != (getattr(buyer, field) or '')
        ]
        if changed_fields:
            for field, value in values.items():
                setattr(buyer, field, value)
            buyer.latitude = None
            buyer.longitude = None
            buyer.location_source = 'AUTO'
            buyer.save()
            try:
                geocode_buyer(buyer, force=True)
            except Exception as e:
                print(f"Geocode error: {e}")

    return Response(_buyer_profile_data(buyer))


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def set_my_buyer_location(request):
    """Set a manual map pin for the logged-in buyer's delivery location"""
    buyer = _get_user_buyer(request.user)
    if buyer is None:
        return Response({'detail': 'No buyer profile found'}, status=404)

    try:
        latitude, longitude = _parse_buyer_coordinates(request.data)
    except ValueError as e:
        return Response({'error': str(e)}, status=400)

    buyer.latitude = latitude
    buyer.longitude = longitude
    buyer.location_source = 'MANUAL'
    buyer.save(update_fields=['latitude', 'longitude', 'location_source', 'updated_at'])
    return Response(_buyer_profile_data(buyer))


@api_view(['GET', 'PATCH'])
@permission_classes([AllowAny])
def appearance_settings(request):
    """Read global appearance settings, or update them as an admin"""
    instance = AppearanceSettings.objects.filter(pk=1).first()
    if request.method == 'GET':
        serializer = AppearanceSettingsSerializer(instance or AppearanceSettings())
        return Response(serializer.data)

    if not user_is_admin(request.user):
        return Response({'error': 'Admin access required'}, status=403)

    if instance is None:
        instance = AppearanceSettings.objects.create(pk=1)
    serializer = AppearanceSettingsSerializer(
        instance,
        data=request.data,
        partial=True,
    )
    serializer.is_valid(raise_exception=True)
    serializer.save()
    return Response(serializer.data)


@api_view(['GET', 'POST'])
@permission_classes([IsAuthenticated])
def get_egg_prices(request):
    """Get egg pricing reference, or set a price (admin only)"""
    from .pricing import EGG_PRICES, get_db_price, get_egg_price, get_order_unit_price

    if request.method == 'POST':
        if not user_is_admin(request.user):
            return Response({'error': 'Admin access required'}, status=403)

        egg_size = str(request.data.get('egg_size', '')).upper()
        if egg_size not in dict(EGG_SIZE_CHOICES):
            return Response({'error': 'Invalid egg size'}, status=400)

        try:
            price = Decimal(str(request.data.get('price_per_egg')))
        except (InvalidOperation, TypeError, ValueError):
            return Response({'error': 'Invalid price_per_egg'}, status=400)
        if not price.is_finite() or price <= 0:
            return Response(
                {'error': 'price_per_egg must be greater than zero'},
                status=400
            )

        is_active = request.data.get('is_active', True)
        if isinstance(is_active, str):
            is_active = is_active.strip().lower() in ('true', '1', 'yes', 'on')

        egg_price, created = EggPrice.objects.update_or_create(
            egg_size=egg_size,
            defaults={
                'price_per_egg': price,
                'is_active': bool(is_active),
                'updated_by': request.user,
            },
        )
        return Response(
            EggPriceSerializer(egg_price).data,
            status=201 if created else 200
        )

    data = []
    for size, types in EGG_PRICES.items():
        db_price = get_db_price(size)
        good_price = float(get_egg_price(size, 'GOOD'))
        dirty_price = float(get_egg_price(size, 'DIRTY'))
        good_tray = float(get_order_unit_price(size, 'GOOD', is_tray=True))
        dirty_tray = float(get_order_unit_price(size, 'DIRTY', is_tray=True))
        data.append({
            'size': size,
            'good_range': types['GOOD'],
            'dirty_range': types['DIRTY'],
            'good_mid': good_price,
            'dirty_mid': dirty_price,
            'good_tray': good_tray,
            'dirty_tray': dirty_tray,
            'price_per_egg': good_price,
            'price_source': 'DB' if db_price is not None else 'FALLBACK',
        })
    return Response(data)


@api_view(['GET', 'PATCH', 'DELETE'])
@permission_classes([IsAuthenticated])
def egg_price_detail(request, egg_size):
    """Read, update, or delete a size price (writes are admin only)"""
    egg_price = get_object_or_404(EggPrice, egg_size=str(egg_size).upper())

    if request.method == 'GET':
        return Response(EggPriceSerializer(egg_price).data)

    if not user_is_admin(request.user):
        return Response({'error': 'Admin access required'}, status=403)

    if request.method == 'DELETE':
        egg_price.delete()
        return Response(status=204)

    if 'price_per_egg' in request.data:
        try:
            price = Decimal(str(request.data['price_per_egg']))
        except (InvalidOperation, TypeError, ValueError):
            return Response({'error': 'Invalid price_per_egg'}, status=400)
        if not price.is_finite() or price <= 0:
            return Response(
                {'error': 'price_per_egg must be greater than zero'},
                status=400
            )
        egg_price.price_per_egg = price

    if 'is_active' in request.data:
        is_active = request.data['is_active']
        if isinstance(is_active, str):
            is_active = is_active.strip().lower() in ('true', '1', 'yes', 'on')
        egg_price.is_active = bool(is_active)

    egg_price.updated_by = request.user
    egg_price.save()
    return Response(EggPriceSerializer(egg_price).data)


@api_view(['POST'])
@permission_classes([IsAdminRole])
def validate_buyer(request):
    """Validate if email/phone belongs to a registered buyer"""
    email = request.data.get('email', '').strip().lower()
    phone = request.data.get('phone', '').strip()
    
    if not email and not phone:
        return Response({'valid': False, 'error': 'Email or phone required'}, status=400)
    
    try:
        buyer = Buyer.objects.get(email__iexact=email)
        # Optional: check phone match
        if phone and buyer.phone != phone:
            return Response({
                'valid': False,
                'error': 'Phone number does not match our records',
            }, status=400)
        
        return Response({
            'valid': True,
            'buyer': {
                'id': buyer.id,
                'name': buyer.name,
                'email': buyer.email,
                'phone': buyer.phone,
                'full_address': buyer.full_address,
            }
        })
    except Buyer.DoesNotExist:
        return Response({
            'valid': False,
            'error': 'Email not registered. Please register first.',
        }, status=404)    

