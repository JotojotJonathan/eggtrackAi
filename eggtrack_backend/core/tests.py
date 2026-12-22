from datetime import timedelta
from decimal import Decimal
import io
import json
import os
import tempfile
import zipfile
from types import SimpleNamespace
from unittest.mock import patch

from botocore.exceptions import ClientError
from django.contrib.auth.models import User
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import override_settings
from django.utils import timezone
from rest_framework.test import APITestCase
from storages.backends.s3 import S3Storage

from . import ai_engine
from .geocode import geocode_buyer
from .media_service import delete_media_file, signed_media_url
from .models import (
    AIForecast,
    Alert,
    AppearanceSettings,
    Buyer,
    Delivery,
    Inventory,
    InventoryItem,
    Notification,
    Order,
    Payment,
    Production,
    StockLog,
    UserProfile,
)


@override_settings(
    EMAIL_BACKEND='django.core.mail.backends.locmem.EmailBackend',
    PASSWORD_HASHERS=['django.contrib.auth.hashers.MD5PasswordHasher'],
)
class EggTrackAPITestCase(APITestCase):
    def setUp(self):
        self.admin = self._make_user('admin', 'ADMIN')
        self.worker = self._make_user('worker', 'WORKER')
        self.delivery_user = self._make_user('driver', 'DELIVERY')
        self.buyer_user = self._make_user('buyer1', 'BUYER', email='buyer1@example.com')
        self.other_buyer_user = self._make_user('buyer2', 'BUYER', email='buyer2@example.com')

        self.buyer = Buyer.objects.create(
            user=self.buyer_user,
            name='Buyer One',
            email='buyer1@example.com',
            phone='09170000001',
            province='Pangasinan',
            municipality='Dagupan',
            barangay='Poblacion',
        )
        self.other_buyer = Buyer.objects.create(
            user=self.other_buyer_user,
            name='Buyer Two',
            email='buyer2@example.com',
            phone='09170000002',
            province='Pangasinan',
            municipality='Dagupan',
            barangay='Poblacion',
        )
        self.today = timezone.now().date()
        self.inventory = Inventory.objects.create(date=self.today)
        self.medium_good = InventoryItem.objects.create(
            inventory=self.inventory,
            egg_size='MEDIUM',
            grade='GOOD',
            available_eggs=100,
        )

    def _make_user(self, username, role, email=''):
        user = User.objects.create_user(
            username=username,
            password='StrongPass123!',
            email=email or f'{username}@example.com',
        )
        UserProfile.objects.create(user=user, role=role)
        return user

    def _auth(self, user):
        self.client.force_authenticate(user=user)

    def _make_order(self, buyer=None, quantity=2, is_tray=True, status='PENDING'):
        order = Order.objects.create(
            buyer=buyer or self.buyer,
            delivery_date=self.today + timedelta(days=1),
            egg_size='MEDIUM',
            egg_type='GOOD',
            is_tray=is_tray,
            quantity=quantity,
            price_per_egg=Decimal('7.00'),
            status=status,
        )
        return order

    # ------------------------------------------------------------------
    # Order approval / rejection / inventory
    # ------------------------------------------------------------------
    def test_approve_reserves_inventory_creates_delivery_and_notifies(self):
        order = self._make_order(quantity=2, is_tray=True)
        self._auth(self.admin)

        response = self.client.post(f'/api/orders/{order.id}/approve/')

        self.assertEqual(response.status_code, 200)
        order.refresh_from_db()
        self.assertEqual(order.status, 'APPROVED')

        self.medium_good.refresh_from_db()
        self.assertEqual(self.medium_good.available_eggs, 40)
        self.assertEqual(self.medium_good.reserved_eggs, 60)

        self.assertTrue(Delivery.objects.filter(order=order, status='PENDING').exists())
        self.assertTrue(
            StockLog.objects.filter(
                action='ORDER_RESERVED',
                reference=f'Order #{order.id}',
                quantity=-60,
            ).exists()
        )
        self.assertTrue(
            Notification.objects.filter(
                user=self.buyer_user,
                notification_type='ORDER_APPROVED',
            ).exists()
        )

    def test_approve_insufficient_stock_rolls_back(self):
        order = self._make_order(quantity=10, is_tray=True)
        self._auth(self.admin)

        response = self.client.post(f'/api/orders/{order.id}/approve/')

        self.assertEqual(response.status_code, 400)
        self.assertIn('Not enough eggs', response.data['error'])
        order.refresh_from_db()
        self.assertEqual(order.status, 'PENDING')
        self.assertFalse(Delivery.objects.filter(order=order).exists())
        self.medium_good.refresh_from_db()
        self.assertEqual(self.medium_good.available_eggs, 100)
        self.assertEqual(self.medium_good.reserved_eggs, 0)

    def test_approve_non_pending_order_is_rejected(self):
        order = self._make_order(status='APPROVED')
        self._auth(self.admin)

        response = self.client.post(f'/api/orders/{order.id}/approve/')

        self.assertEqual(response.status_code, 400)
        self.assertIn('Only pending orders', response.data['error'])

    def test_approve_requires_admin_role(self):
        order = self._make_order()
        self._auth(self.worker)

        response = self.client.post(f'/api/orders/{order.id}/approve/')

        self.assertEqual(response.status_code, 403)
        order.refresh_from_db()
        self.assertEqual(order.status, 'PENDING')

    def test_approve_missing_order_returns_404(self):
        self._auth(self.admin)
        response = self.client.post('/api/orders/999999/approve/')
        self.assertEqual(response.status_code, 404)

    def test_reject_releases_reserved_inventory(self):
        order = self._make_order(quantity=2, is_tray=True)
        self._auth(self.admin)
        self.assertEqual(
            self.client.post(f'/api/orders/{order.id}/approve/').status_code,
            200,
        )

        response = self.client.post(
            f'/api/orders/{order.id}/reject/',
            {'cancellation_reason': 'Customer requested cancellation'},
            format='json',
        )

        self.assertEqual(response.status_code, 200)
        order.refresh_from_db()
        self.assertEqual(order.status, 'CANCELLED')
        self.assertEqual(order.cancellation_reason, 'Customer requested cancellation')
        self.assertIsNotNone(order.cancelled_at)
        self.assertEqual(order.cancelled_by, self.admin)
        self.assertEqual(response.data['cancellation_reason'], 'Customer requested cancellation')
        self.medium_good.refresh_from_db()
        self.assertEqual(self.medium_good.available_eggs, 100)
        self.assertEqual(self.medium_good.reserved_eggs, 0)
        self.assertTrue(
            StockLog.objects.filter(
                action='ORDER_CANCELLED',
                reference=f'Order #{order.id}',
            ).exists()
        )
        self.assertTrue(
            Notification.objects.filter(
                user=self.buyer_user,
                notification_type='ORDER_REJECTED',
                message__contains='Customer requested cancellation',
            ).exists()
        )
        self.assertTrue(
            Delivery.objects.filter(
                order=order,
                status='FAILED',
                failure_reason__contains='Customer requested cancellation',
            ).exists()
        )

    def test_reject_requires_cancellation_reason(self):
        order = self._make_order(status='PENDING')
        self._auth(self.admin)
        response = self.client.post(
            f'/api/orders/{order.id}/reject/',
            {'cancellation_reason': '   '},
            format='json',
        )
        self.assertEqual(response.status_code, 400)
        order.refresh_from_db()
        self.assertEqual(order.status, 'PENDING')

    def test_reject_completed_or_cancelled_order_is_rejected(self):
        order = self._make_order(status='COMPLETED')
        self._auth(self.admin)
        response = self.client.post(
            f'/api/orders/{order.id}/reject/',
            {'cancellation_reason': 'Too late'},
            format='json',
        )
        self.assertEqual(response.status_code, 400)

    def test_reject_pending_order_does_not_touch_inventory(self):
        order = self._make_order(status='PENDING')
        self._auth(self.admin)
        response = self.client.post(
            f'/api/orders/{order.id}/reject/',
            {'cancellation_reason': 'Out of stock'},
            format='json',
        )
        self.assertEqual(response.status_code, 200)
        self.medium_good.refresh_from_db()
        self.assertEqual(self.medium_good.available_eggs, 100)
        self.assertEqual(self.medium_good.reserved_eggs, 0)

    # ------------------------------------------------------------------
    # Payment ledger
    # ------------------------------------------------------------------
    def test_update_payment_adds_ledger_entry_and_rejects_decrease(self):
        order = self._make_order(quantity=10, is_tray=False)
        total = order.total_amount
        self.assertGreater(total, Decimal('20'))
        self._auth(self.admin)

        response = self.client.post(
            f'/api/orders/{order.id}/update_payment/',
            {
                'payment_method': 'GCASH',
                'amount_paid': '20.00',
                'payment_reference': 'REF-1',
            },
            format='json',
        )
        self.assertEqual(response.status_code, 200)
        order.refresh_from_db()
        self.assertEqual(order.amount_paid, Decimal('20.00'))
        self.assertEqual(order.payment_status, 'PARTIAL')
        self.assertEqual(order.payment_method, 'GCASH')
        self.assertEqual(order.payments.count(), 1)

        decrease = self.client.post(
            f'/api/orders/{order.id}/update_payment/',
            {'amount_paid': '10.00'},
            format='json',
        )
        self.assertEqual(decrease.status_code, 400)
        self.assertIn('payment ledger', decrease.data['error'])

        full = self.client.post(
            f'/api/orders/{order.id}/update_payment/',
            {'amount_paid': str(total)},
            format='json',
        )
        self.assertEqual(full.status_code, 200)
        order.refresh_from_db()
        self.assertEqual(order.payment_status, 'PAID')

    def test_update_payment_invalid_amount_and_method(self):
        order = self._make_order()
        self._auth(self.admin)

        bad_method = self.client.post(
            f'/api/orders/{order.id}/update_payment/',
            {'payment_method': 'CASH', 'amount_paid': '10'},
            format='json',
        )
        self.assertEqual(bad_method.status_code, 400)

        bad_amount = self.client.post(
            f'/api/orders/{order.id}/update_payment/',
            {'amount_paid': '-5'},
            format='json',
        )
        self.assertEqual(bad_amount.status_code, 400)

        overpay = self.client.post(
            f'/api/orders/{order.id}/update_payment/',
            {'amount_paid': str(order.total_amount + Decimal('1.00'))},
            format='json',
        )
        self.assertEqual(overpay.status_code, 400)

        overpay_ledger = self.client.post(
            f'/api/orders/{order.id}/payments/',
            {'amount': str(order.total_amount + Decimal('1.00'))},
            format='json',
        )
        self.assertEqual(overpay_ledger.status_code, 400)

    def test_payment_endpoint_permissions_and_ownership(self):
        order = self._make_order(quantity=10, is_tray=False)
        self._auth(self.admin)
        created = self.client.post(
            f'/api/orders/{order.id}/payments/',
            {'amount': '15.00', 'method': 'COD'},
            format='json',
        )
        self.assertEqual(created.status_code, 201)
        payment_id = created.data['id']
        order.refresh_from_db()
        self.assertEqual(order.amount_paid, Decimal('15.00'))

        self._auth(self.buyer_user)
        own = self.client.get(f'/api/orders/{order.id}/payments/')
        self.assertEqual(own.status_code, 200)
        self.assertEqual(len(own.data), 1)

        self._auth(self.other_buyer_user)
        other = self.client.get(f'/api/orders/{order.id}/payments/')
        self.assertEqual(other.status_code, 403)

        self._auth(self.buyer_user)
        forbidden = self.client.post(
            f'/api/orders/{order.id}/payments/',
            {'amount': '5.00'},
            format='json',
        )
        self.assertEqual(forbidden.status_code, 403)

        self._auth(self.admin)
        updated = self.client.patch(
            f'/api/orders/{order.id}/payments/{payment_id}/',
            {'amount': '25.00'},
            format='json',
        )
        self.assertEqual(updated.status_code, 200)
        order.refresh_from_db()
        self.assertEqual(order.amount_paid, Decimal('25.00'))

        deleted = self.client.delete(
            f'/api/orders/{order.id}/payments/{payment_id}/'
        )
        self.assertEqual(deleted.status_code, 200)
        order.refresh_from_db()
        self.assertEqual(order.amount_paid, Decimal('0'))
        self.assertEqual(order.payment_status, 'UNPAID')
        self.assertFalse(Payment.objects.filter(pk=payment_id).exists())

    # ------------------------------------------------------------------
    # Inventory stock logs
    # ------------------------------------------------------------------
    def test_stock_logs_filters_and_pagination(self):
        for idx in range(3):
            StockLog.objects.create(
                inventory=self.inventory,
                action='ORDER_RESERVED',
                quantity=-(idx + 1),
                egg_size='MEDIUM',
                grade='GOOD',
                reference=f'Order #{idx + 1}',
                notes=f'Reserved batch {idx + 1}',
            )
        StockLog.objects.create(
            inventory=self.inventory,
            action='ADJUSTMENT',
            quantity=5,
            egg_size='LARGE',
            grade='DIRTY',
            reference='Manual',
            notes='Adjustment',
        )
        self._auth(self.worker)

        filtered = self.client.get(
            '/api/inventory/logs/?action=ORDER_RESERVED&egg_size=MEDIUM'
        )
        self.assertEqual(filtered.status_code, 200)
        self.assertEqual(filtered['X-Total-Count'], '3')
        self.assertEqual(len(filtered.data), 3)

        page = self.client.get(
            '/api/inventory/logs/?action=ORDER_RESERVED&limit=2&offset=1'
        )
        self.assertEqual(page.status_code, 200)
        self.assertEqual(page['X-Total-Count'], '3')
        self.assertEqual(len(page.data), 2)

        searched = self.client.get('/api/inventory/logs/?search=batch 2')
        self.assertEqual(searched['X-Total-Count'], '1')
        self.assertEqual(searched.data[0]['reference'], 'Order #2')

        by_grade = self.client.get('/api/inventory/logs/?grade=DIRTY')
        self.assertEqual(by_grade['X-Total-Count'], '1')

        clamped = self.client.get('/api/inventory/logs/?limit=9999')
        self.assertEqual(clamped.status_code, 200)
        self.assertEqual(len(clamped.data), 4)

    # ------------------------------------------------------------------
    # Registration / staff creation
    # ------------------------------------------------------------------
    @patch('core.views._geocode_buyer_async')
    def test_register_buyer_creates_user_buyer_and_welcome_notification(self, geocode):
        payload = {
            'username': 'newbuyer',
            'password': 'VeryStrongPass123!',
            'email': 'newbuyer@example.com',
            'name': 'New Buyer',
            'phone': '09171234567',
            'province': 'Pangasinan',
            'municipality': 'Dagupan',
            'barangay': 'Poblacion',
        }
        response = self.client.post('/api/auth/register/', payload, format='json')

        self.assertEqual(response.status_code, 201)
        user = User.objects.get(username='newbuyer')
        self.assertEqual(user.profile.role, 'BUYER')
        buyer = Buyer.objects.get(email='newbuyer@example.com')
        self.assertEqual(buyer.user_id, user.id)
        self.assertEqual(buyer.phone, '09171234567')
        geocode.assert_called_once_with(buyer.id)
        self.assertTrue(
            Notification.objects.filter(
                user=user, notification_type='SYSTEM'
            ).exists()
        )

        duplicate = self.client.post('/api/auth/register/', payload, format='json')
        self.assertEqual(duplicate.status_code, 400)

    def test_register_buyer_validation(self):
        base = {
            'username': 'validname',
            'password': 'VeryStrongPass123!',
            'email': 'valid@example.com',
            'name': 'Valid Name',
            'phone': '09171234567',
            'province': 'Pangasinan',
            'municipality': 'Dagupan',
            'barangay': 'Poblacion',
        }

        cases = [
            ({**base, 'username': 'ab'}, 'Username must be'),
            ({**base, 'username': 'bad name!'}, 'invalid characters'),
            ({**base, 'email': 'not-an-email'}, 'Invalid email'),
            ({**base, 'phone': 'abc'}, 'Invalid phone'),
            ({**base, 'password': '123'}, 'password'),
            ({**base, 'email': 'buyer1@example.com'}, 'already registered'),
        ]
        for payload, message in cases:
            with self.subTest(message=message):
                response = self.client.post('/api/auth/register/', payload, format='json')
                self.assertEqual(response.status_code, 400)
                self.assertIn(message.lower(), response.data['error'].lower())

    @patch('core.views._geocode_buyer_async')
    def test_phone_validation_requires_09_and_exactly_eleven_digits(self, geocode):
        base = {
            'username': 'phonebuyer',
            'password': 'VeryStrongPass123!',
            'email': 'phonebuyer@example.com',
            'name': 'Phone Buyer',
            'phone': '09171234567',
            'province': 'Pangasinan',
            'municipality': 'Dagupan',
            'barangay': 'Poblacion',
        }
        invalid_numbers = [
            '0917123456',
            '091712345678',
            '08171234567',
            '0917123456a',
            '+639171234567',
            '0917 123 4567',
        ]
        for invalid in invalid_numbers:
            with self.subTest(phone=invalid):
                response = self.client.post(
                    '/api/auth/register/',
                    {**base, 'phone': invalid},
                    format='json',
                )
                self.assertEqual(response.status_code, 400)
                self.assertIn('Invalid phone number', response.data['error'])

        valid = self.client.post('/api/auth/register/', base, format='json')
        self.assertEqual(valid.status_code, 201)
        geocode.assert_called_once()

    def test_admin_buyer_and_staff_phone_validation(self):
        self._auth(self.admin)
        invalid_buyer = self.client.post(
            '/api/buyers/',
            {
                'name': 'Invalid Phone Buyer',
                'email': 'invalidphone@example.com',
                'phone': '639171234567',
            },
            format='json',
        )
        self.assertEqual(invalid_buyer.status_code, 400)
        self.assertIn('phone', invalid_buyer.data)

        with patch('core.views.geocode_buyer'):
            valid_buyer = self.client.post(
                '/api/buyers/',
                {
                    'name': 'Valid Phone Buyer',
                    'email': 'validphone@example.com',
                    'phone': '09171234567',
                },
                format='json',
            )
        self.assertEqual(valid_buyer.status_code, 201)

        invalid_staff = self.client.post(
            '/api/auth/create_staff/',
            {
                'username': 'invalidstaffphone',
                'password': 'VeryStrongPass123!',
                'role': 'WORKER',
                'name': 'Invalid Staff',
                'phone': '08171234567',
            },
            format='json',
        )
        self.assertEqual(invalid_staff.status_code, 400)
        self.assertIn('Invalid phone number', invalid_staff.data['error'])

    def test_create_staff_account(self):
        self._auth(self.admin)
        response = self.client.post(
            '/api/auth/create_staff/',
            {
                'username': 'newdriver',
                'password': 'VeryStrongPass123!',
                'role': 'delivery',
                'first_name': 'Juan',
                'last_name': 'Dela Cruz',
                'email': 'juan@example.com',
            },
            format='json',
        )
        self.assertEqual(response.status_code, 201)
        user = User.objects.get(username='newdriver')
        self.assertEqual(user.first_name, 'Juan')
        self.assertEqual(user.last_name, 'Dela Cruz')
        self.assertEqual(user.profile.role, 'DELIVERY')

        invalid_role = self.client.post(
            '/api/auth/create_staff/',
            {
                'username': 'badrole',
                'password': 'VeryStrongPass123!',
                'role': 'SUPER',
                'name': 'Bad Role',
            },
            format='json',
        )
        self.assertEqual(invalid_role.status_code, 400)

        missing_name = self.client.post(
            '/api/auth/create_staff/',
            {
                'username': 'noname',
                'password': 'VeryStrongPass123!',
                'role': 'WORKER',
            },
            format='json',
        )
        self.assertEqual(missing_name.status_code, 400)

        weak = self.client.post(
            '/api/auth/create_staff/',
            {
                'username': 'weakpass',
                'password': '123',
                'role': 'WORKER',
                'name': 'Weak Pass',
            },
            format='json',
        )
        self.assertEqual(weak.status_code, 400)

        self._auth(self.worker)
        forbidden = self.client.post(
            '/api/auth/create_staff/',
            {
                'username': 'forbidden',
                'password': 'VeryStrongPass123!',
                'role': 'WORKER',
                'name': 'Forbidden',
            },
            format='json',
        )
        self.assertEqual(forbidden.status_code, 403)

    # ------------------------------------------------------------------
    # Auth profile update / password change
    # ------------------------------------------------------------------
    def test_patch_me_updates_email_and_syncs_buyer(self):
        self._auth(self.buyer_user)
        response = self.client.patch(
            '/api/auth/me/',
            {'email': 'buyer1-new@example.com'},
            format='json',
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data['email'], 'buyer1-new@example.com')
        self.buyer_user.refresh_from_db()
        self.buyer.refresh_from_db()
        self.assertEqual(self.buyer_user.email, 'buyer1-new@example.com')
        self.assertEqual(self.buyer.email, 'buyer1-new@example.com')

        duplicate = self.client.patch(
            '/api/auth/me/',
            {'email': 'buyer2@example.com'},
            format='json',
        )
        self.assertEqual(duplicate.status_code, 400)

        invalid = self.client.patch(
            '/api/auth/me/',
            {'email': 'invalid'},
            format='json',
        )
        self.assertEqual(invalid.status_code, 400)

    def test_change_password(self):
        self._auth(self.worker)

        wrong_old = self.client.post(
            '/api/auth/change_password/',
            {'old_password': 'WrongPass123!', 'new_password': 'AnotherStrongPass123!'},
            format='json',
        )
        self.assertEqual(wrong_old.status_code, 400)
        self.assertIn('incorrect', wrong_old.data['error'].lower())

        weak = self.client.post(
            '/api/auth/change_password/',
            {'old_password': 'StrongPass123!', 'new_password': '123'},
            format='json',
        )
        self.assertEqual(weak.status_code, 400)

        success = self.client.post(
            '/api/auth/change_password/',
            {'old_password': 'StrongPass123!', 'new_password': 'AnotherStrongPass123!'},
            format='json',
        )
        self.assertEqual(success.status_code, 200)
        self.worker.refresh_from_db()
        self.assertTrue(self.worker.check_password('AnotherStrongPass123!'))

    # ------------------------------------------------------------------
    # Permissions and queryset scoping
    # ------------------------------------------------------------------
    def test_admin_only_endpoints(self):
        self._auth(self.worker)
        for url in (
            '/api/buyers/',
            '/api/alerts/',
            '/api/users/',
            '/api/reports/',
            '/api/export/orders/',
            '/api/export/buyers/',
            '/api/ai/run/',
        ):
            with self.subTest(url=url):
                response = self.client.get(url)
                self.assertEqual(response.status_code, 403)

        self._auth(self.admin)
        for url in (
            '/api/buyers/',
            '/api/alerts/',
            '/api/users/',
            '/api/reports/',
            '/api/export/orders/',
        ):
            with self.subTest(url=url):
                response = self.client.get(url)
                self.assertEqual(response.status_code, 200)

    def test_export_orders_returns_csv(self):
        self._make_order()
        self._auth(self.admin)
        response = self.client.get('/api/export/orders/')
        self.assertEqual(response.status_code, 200)
        self.assertIn('text/csv', response['Content-Type'])

    def test_order_queryset_scoping(self):
        own_order = self._make_order(buyer=self.buyer)
        other_order = self._make_order(buyer=self.other_buyer)

        self._auth(self.buyer_user)
        response = self.client.get('/api/orders/')
        ids = [row['id'] for row in response.data]
        self.assertEqual(ids, [own_order.id])
        self.assertNotIn(other_order.id, ids)

        self._auth(self.worker)
        response = self.client.get('/api/orders/')
        self.assertEqual(response.data, [])

        self._auth(self.admin)
        response = self.client.get('/api/orders/')
        self.assertEqual(len(response.data), 2)

    def test_buyer_can_only_create_order_for_own_buyer_profile(self):
        payload = {
            'buyer': self.buyer.id,
            'delivery_date': str(self.today + timedelta(days=1)),
            'egg_size': 'MEDIUM',
            'egg_type': 'GOOD',
            'is_tray': True,
            'quantity': 1,
        }
        self._auth(self.buyer_user)
        own = self.client.post('/api/orders/', payload, format='json')
        self.assertEqual(own.status_code, 201)

        payload['buyer'] = self.other_buyer.id
        other = self.client.post('/api/orders/', payload, format='json')
        self.assertEqual(other.status_code, 403)

    def test_delivery_queryset_scoped_to_assigned_staff(self):
        order = self._make_order(status='APPROVED')
        mine = Delivery.objects.create(
            order=order,
            delivery_staff=self.delivery_user,
            delivery_date=timezone.now(),
        )
        other_driver = self._make_user('driver2', 'DELIVERY')
        other_order = self._make_order(buyer=self.other_buyer, status='APPROVED')
        Delivery.objects.create(
            order=other_order,
            delivery_staff=other_driver,
            delivery_date=timezone.now(),
        )

        self._auth(self.delivery_user)
        response = self.client.get('/api/deliveries/')
        self.assertEqual([row['id'] for row in response.data], [mine.id])

        self._auth(self.worker)
        response = self.client.get('/api/deliveries/')
        self.assertEqual(response.data, [])

    # ------------------------------------------------------------------
    # Delivery lifecycle
    # ------------------------------------------------------------------
    def test_mark_delivered_moves_reserved_to_sold(self):
        order = self._make_order(quantity=1, is_tray=True)
        self._auth(self.admin)
        self.assertEqual(
            self.client.post(f'/api/orders/{order.id}/approve/').status_code,
            200,
        )
        delivery = Delivery.objects.get(order=order)
        delivery.delivery_staff = self.delivery_user
        delivery.save(update_fields=['delivery_staff'])

        self._auth(self.delivery_user)
        response = self.client.post(
            f'/api/deliveries/{delivery.id}/mark_delivered/',
            {},
            format='json',
        )
        self.assertEqual(response.status_code, 200)
        delivery.refresh_from_db()
        order.refresh_from_db()
        self.assertEqual(delivery.status, 'DELIVERED')
        self.assertIsNotNone(delivery.delivered_at)
        self.assertEqual(order.status, 'COMPLETED')
        self.medium_good.refresh_from_db()
        self.assertEqual(self.medium_good.reserved_eggs, 0)
        self.assertEqual(self.medium_good.sold_eggs, 30)
        self.assertTrue(
            StockLog.objects.filter(
                action='DELIVERED',
                reference=f'Order #{order.id}',
            ).exists()
        )

    def _approved_delivery(self, buyer=None):
        order = self._make_order(buyer=buyer or self.buyer, quantity=1, is_tray=True)
        self._auth(self.admin)
        self.assertEqual(
            self.client.post(f'/api/orders/{order.id}/approve/').status_code,
            200,
        )
        delivery = Delivery.objects.get(order=order)
        delivery.delivery_staff = self.delivery_user
        delivery.save(update_fields=['delivery_staff'])
        self._auth(self.delivery_user)
        return order, delivery

    def test_mark_delivered_uploads_photo_and_records_full_payment(self):
        order, delivery = self._approved_delivery()
        total = order.total_amount
        upload = SimpleUploadedFile(
            'proof.png', b'\x89PNG\r\n\x1a\nfake-image', content_type='image/png'
        )

        with tempfile.TemporaryDirectory() as media_root:
            with self.settings(MEDIA_ROOT=media_root):
                response = self.client.post(
                    f'/api/deliveries/{delivery.id}/mark_delivered/',
                    {
                        'photo_proof': upload,
                        'amount_paid': str(total),
                        'payment_method': 'GCASH',
                        'payment_reference': 'GC-REF-1',
                    },
                    format='multipart',
                )
                self.assertEqual(response.status_code, 200)
                data = response.data['delivery']
                self.assertIn('/media/delivery_proofs/', data['photo_proof'])
                self.assertNotIn('signature', data)
                self.assertNotIn('signature_data', data)
                self.assertEqual(data['order_payment_status'], 'PAID')
                self.assertEqual(Decimal(data['order_amount_paid']), total)
                self.assertEqual(Decimal(data['order_balance']), Decimal('0.00'))

        order.refresh_from_db()
        delivery.refresh_from_db()
        self.assertEqual(delivery.status, 'DELIVERED')
        self.assertTrue(delivery.photo_proof.name.endswith('proof.png'))
        self.assertEqual(order.payment_status, 'PAID')
        self.assertEqual(order.payment_method, 'GCASH')
        self.assertEqual(order.payment_reference, 'GC-REF-1')
        payment = Payment.objects.get(order=order)
        self.assertEqual(payment.amount, total)
        self.assertEqual(payment.method, 'GCASH')
        self.assertEqual(payment.reference, 'GC-REF-1')

        self._auth(self.admin)
        listing = self.client.get(f'/api/deliveries/{delivery.id}/')
        self.assertNotIn('signature', listing.data)
        self.assertNotIn('signature_data', listing.data)

    def test_mark_delivered_records_partial_payment(self):
        order, delivery = self._approved_delivery()
        total = order.total_amount
        partial = (total / 2).quantize(Decimal('0.01'))
        remaining = total - partial

        response = self.client.post(
            f'/api/deliveries/{delivery.id}/mark_delivered/',
            {
                'amount_paid': str(partial),
                'payment_method': 'MAYA',
                'payment_reference': 'MY-1',
            },
            format='multipart',
        )

        self.assertEqual(response.status_code, 200)
        data = response.data['delivery']
        self.assertEqual(data['order_payment_status'], 'PARTIAL')
        self.assertEqual(Decimal(data['order_amount_paid']), partial)
        self.assertEqual(Decimal(data['order_balance']), remaining)
        order.refresh_from_db()
        self.assertEqual(order.amount_paid, partial)
        self.assertEqual(order.payment_status, 'PARTIAL')
        self.assertEqual(order.payments.count(), 1)

    def test_mark_delivered_rejects_invalid_or_decreased_payment(self):
        order, delivery = self._approved_delivery()
        total = order.total_amount
        existing = (total / 2).quantize(Decimal('0.01'))
        Payment.objects.create(order=order, amount=existing, method='COD')
        order.amount_paid = existing
        order.payment_status = 'PARTIAL'
        order.save(update_fields=['amount_paid', 'payment_status'])

        for payload in (
            {'amount_paid': str(existing - Decimal('0.01')), 'payment_method': 'COD'},
            {'amount_paid': str(total), 'payment_method': 'CRYPTO'},
            {'amount_paid': '-1', 'payment_method': 'COD'},
            {'amount_paid': str(total + Decimal('1.00')), 'payment_method': 'COD'},
        ):
            response = self.client.post(
                f'/api/deliveries/{delivery.id}/mark_delivered/',
                payload,
                format='multipart',
            )
            self.assertEqual(response.status_code, 400)
            self.assertIn('error', response.data)

        delivery.refresh_from_db()
        order.refresh_from_db()
        self.assertEqual(delivery.status, 'PENDING')
        self.assertEqual(order.status, 'APPROVED')
        self.assertEqual(order.amount_paid, existing)
        self.assertEqual(order.payments.count(), 1)

    # ------------------------------------------------------------------
    # AI aggregation
    # ------------------------------------------------------------------
    def test_forecast_aggregates_multiple_batches_per_day(self):
        base = self.today - timedelta(days=7)
        for day in range(7):
            Production.objects.create(
                date=base + timedelta(days=day),
                batch_name='Batch A',
                total_eggs=100,
                good_eggs=95,
            )
            Production.objects.create(
                date=base + timedelta(days=day),
                batch_name='Batch B',
                total_eggs=100,
                good_eggs=95,
            )

        prediction = ai_engine.predict_tomorrow_production()

        self.assertIsNotNone(prediction)
        self.assertGreater(prediction['predicted_eggs'], 150)
        self.assertLess(prediction['predicted_eggs'], 250)

    def test_detect_anomaly_aggregates_multiple_batches(self):
        base = self.today - timedelta(days=14)
        for day in range(14):
            Production.objects.create(
                date=base + timedelta(days=day),
                batch_name='Batch A',
                total_eggs=90 + day,
                good_eggs=85 + day,
            )
            Production.objects.create(
                date=base + timedelta(days=day),
                batch_name='Batch B',
                total_eggs=90 + day,
                good_eggs=85 + day,
            )
        today_record = Production.objects.create(
            date=self.today,
            batch_name='Batch A',
            total_eggs=20,
            good_eggs=20,
        )

        result = ai_engine.detect_anomaly()

        self.assertTrue(result['detected'])
        self.assertEqual(result['today'], 20)
        self.assertTrue(
            Alert.objects.filter(
                alert_type='ANOMALY',
                related_production=today_record,
            ).exists()
        )

    def test_forecast_metrics_and_actual_backfill(self):
        base = self.today - timedelta(days=7)
        records = []
        for day in range(7):
            records.append(
                Production.objects.create(
                    date=base + timedelta(days=day),
                    batch_name='Batch A',
                    total_eggs=200,
                    good_eggs=195,
                )
            )

        prediction = ai_engine.predict_tomorrow_production()
        self.assertIn('backtest_mae', prediction)
        self.assertIn('backtest_mape', prediction)
        self.assertIn('model_used', prediction)
        self.assertIn('training_days', prediction)
        self.assertEqual(prediction['training_days'], 8)

        forecast = AIForecast.objects.create(
            production=records[-1],
            forecasted_date=self.today,
            forecasted_eggs=190,
            model_used='Ensemble',
        )
        Production.objects.create(
            date=self.today,
            batch_name='Batch A',
            total_eggs=205,
            good_eggs=200,
        )
        changed = ai_engine.backfill_forecast_actuals()
        self.assertEqual(changed, 1)
        forecast.refresh_from_db()
        self.assertEqual(forecast.actual_eggs, 205)
        self.assertIsNotNone(forecast.accuracy)

    def test_low_stock_alert_deduplicates_and_notifies_admin(self):
        from .alerts_service import check_low_stock
        self.medium_good.available_eggs = 40
        self.medium_good.save(update_fields=['available_eggs'])

        first = check_low_stock()
        second = check_low_stock()

        self.assertTrue(first['detected'])
        self.assertFalse(second['detected'])
        self.assertEqual(Alert.objects.filter(alert_type='LOW_STOCK').count(), 1)
        self.assertTrue(
            Notification.objects.filter(
                user=self.admin,
                notification_type='LOW_STOCK',
            ).exists()
        )

    # ------------------------------------------------------------------
    # Manual location / avatar / password reset / backup
    # ------------------------------------------------------------------
    def test_geocode_prefers_structured_purok_and_verifies_barangay(self):
        self.buyer.purok = 'Purok 3'
        self.buyer.landmark = 'Near chapel'
        self.buyer.save(update_fields=['purok', 'landmark'])
        location = SimpleNamespace(
            latitude=16.0433,
            longitude=120.3333,
            raw={
                'address': {
                    'village': 'Poblacion',
                    'town': 'Dagupan',
                    'state': 'Pangasinan',
                }
            },
        )

        with patch('core.geocode._geocode_query', return_value=location) as geocode_query, \
                patch('core.geocode.time.sleep'):
            result = geocode_buyer(self.buyer, force=True)

        self.assertEqual(result, (16.0433, 120.3333))
        self.buyer.refresh_from_db()
        self.assertEqual(self.buyer.location_source, 'AUTO')
        geocode_query.assert_called_once_with(
            'Purok 3, Near chapel, Barangay Poblacion, Dagupan, Pangasinan, Philippines'
        )

    def test_geocode_rejects_wrong_barangay_and_clears_stale_auto_coordinates(self):
        self.buyer.purok = 'Purok 3'
        self.buyer.latitude = 16.0
        self.buyer.longitude = 120.0
        self.buyer.location_source = 'AUTO'
        self.buyer.save(update_fields=['purok', 'latitude', 'longitude', 'location_source'])
        wrong_location = SimpleNamespace(
            latitude=16.05,
            longitude=120.34,
            raw={
                'address': {
                    'village': 'Lucao',
                    'town': 'Dagupan',
                    'state': 'Pangasinan',
                }
            },
        )

        with patch('core.geocode._geocode_query', return_value=wrong_location) as geocode_query, \
                patch('core.geocode.time.sleep'):
            result = geocode_buyer(self.buyer, force=True)

        self.assertIsNone(result)
        self.buyer.refresh_from_db()
        self.assertIsNone(self.buyer.latitude)
        self.assertIsNone(self.buyer.longitude)
        self.assertEqual(self.buyer.location_source, 'AUTO')
        self.assertTrue(geocode_query.called)
        for call in geocode_query.call_args_list:
            self.assertIn('Barangay Poblacion', call.args[0])
            self.assertNotEqual(call.args[0], 'Dagupan, Pangasinan, Philippines')
            self.assertNotEqual(call.args[0], 'Pangasinan, Philippines')

    def test_geocode_falls_back_to_verified_barangay_center(self):
        self.buyer.purok = 'Purok 9'
        self.buyer.save(update_fields=['purok'])
        barangay_location = SimpleNamespace(
            latitude=16.041,
            longitude=120.331,
            raw={
                'address': {
                    'village': 'Poblacion',
                    'town': 'Dagupan',
                    'state': 'Pangasinan',
                }
            },
        )
        queries = []

        def fake_geocode(query, structured=None):
            queries.append(query)
            if query.startswith('Barangay Poblacion'):
                return barangay_location
            return None

        with patch('core.geocode._geocode_query', side_effect=fake_geocode), \
                patch('core.geocode.time.sleep'):
            result = geocode_buyer(self.buyer, force=True)

        self.assertEqual(result, (16.041, 120.331))
        self.assertTrue(queries[-1].startswith('Barangay Poblacion'))
        self.buyer.refresh_from_db()
        self.assertAlmostEqual(self.buyer.latitude, 16.041)

    def test_geocode_force_preserves_manual_pin(self):
        self.buyer.latitude = 16.0433
        self.buyer.longitude = 120.3333
        self.buyer.location_source = 'MANUAL'
        self.buyer.save(update_fields=['latitude', 'longitude', 'location_source'])

        with patch('core.geocode._geocode_query') as geocode_query:
            result = geocode_buyer(self.buyer, force=True)

        self.assertEqual(result, (16.0433, 120.3333))
        geocode_query.assert_not_called()

    def test_geocode_all_force_only_updates_auto_buyers(self):
        self.buyer.latitude = 16.0433
        self.buyer.longitude = 120.3333
        self.buyer.location_source = 'MANUAL'
        self.buyer.save(update_fields=['latitude', 'longitude', 'location_source'])

        self._auth(self.admin)
        with patch('core.views.geocode_buyer', return_value=(16.04, 120.33)) as geocode:
            response = self.client.post(
                '/api/buyers/geocode_all/',
                {'force': True},
                format='json',
            )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data, {'geocoded': 1, 'total': 1})
        geocode.assert_called_once_with(self.other_buyer, force=True)

    def test_set_location_pins_buyer_manually(self):
        self._auth(self.admin)
        response = self.client.post(
            f'/api/buyers/{self.buyer.id}/set_location/',
            {'latitude': 16.0433, 'longitude': 120.3333},
            format='json',
        )
        self.assertEqual(response.status_code, 200)
        self.buyer.refresh_from_db()
        self.assertEqual(self.buyer.location_source, 'MANUAL')
        self.assertAlmostEqual(self.buyer.latitude, 16.0433)

        invalid = self.client.post(
            f'/api/buyers/{self.buyer.id}/set_location/',
            {'latitude': 200, 'longitude': 120},
            format='json',
        )
        self.assertEqual(invalid.status_code, 400)

        self._auth(self.worker)
        forbidden = self.client.post(
            f'/api/buyers/{self.buyer.id}/set_location/',
            {'latitude': 16.0433, 'longitude': 120.3333},
            format='json',
        )
        self.assertEqual(forbidden.status_code, 403)

    @patch('core.views.geocode_buyer', return_value=(16.05, 120.34))
    def test_buyer_can_update_own_structured_address(self, geocode):
        self.buyer.latitude = 16.0
        self.buyer.longitude = 120.0
        self.buyer.location_source = 'AUTO'
        self.buyer.save(update_fields=['latitude', 'longitude', 'location_source'])
        self._auth(self.buyer_user)

        response = self.client.patch(
            '/api/buyers/me/',
            {
                'province': 'Bohol',
                'municipality': 'Tagbilaran City',
                'barangay': 'Poblacion I',
                'purok': 'Purok 2',
                'landmark': 'Near plaza',
            },
            format='json',
        )

        self.assertEqual(response.status_code, 200)
        self.buyer.refresh_from_db()
        self.assertEqual(self.buyer.province, 'Bohol')
        self.assertEqual(self.buyer.municipality, 'Tagbilaran City')
        self.assertEqual(self.buyer.barangay, 'Poblacion I')
        self.assertEqual(self.buyer.purok, 'Purok 2')
        self.assertEqual(self.buyer.landmark, 'Near plaza')
        self.assertIsNone(self.buyer.latitude)
        self.assertIsNone(self.buyer.longitude)
        self.assertEqual(self.buyer.location_source, 'AUTO')
        geocode.assert_called_once_with(self.buyer, force=True)
        self.assertEqual(response.data['location_source'], 'AUTO')
        self.other_buyer.refresh_from_db()
        self.assertEqual(self.other_buyer.province, 'Pangasinan')

    def test_buyer_address_update_validation(self):
        self._auth(self.buyer_user)
        missing = self.client.patch(
            '/api/buyers/me/',
            {'province': 'Bohol', 'municipality': '', 'barangay': 'Poblacion'},
            format='json',
        )
        self.assertEqual(missing.status_code, 400)
        self.assertIn('municipality', missing.data['error'])

        no_fields = self.client.patch(
            '/api/buyers/me/',
            {'name': 'Changed'},
            format='json',
        )
        self.assertEqual(no_fields.status_code, 400)

        self._auth(self.worker)
        forbidden = self.client.patch(
            '/api/buyers/me/',
            {'province': 'Bohol', 'municipality': 'Tagbilaran City', 'barangay': 'Poblacion I'},
            format='json',
        )
        self.assertEqual(forbidden.status_code, 404)

    @patch('core.views.geocode_buyer', return_value=(16.05, 120.34))
    def test_buyer_manual_pin_precedence_and_structured_update_resets_it(self, geocode):
        self._auth(self.buyer_user)
        pinned = self.client.post(
            '/api/buyers/me/location/',
            {'latitude': 9.9912, 'longitude': 124.3456},
            format='json',
        )
        self.assertEqual(pinned.status_code, 200)
        self.buyer.refresh_from_db()
        self.assertEqual(self.buyer.location_source, 'MANUAL')
        self.assertAlmostEqual(self.buyer.latitude, 9.9912)
        self.assertAlmostEqual(self.buyer.longitude, 124.3456)
        self.assertEqual(pinned.data['location_source'], 'MANUAL')
        geocode.assert_not_called()

        invalid = self.client.post(
            '/api/buyers/me/location/',
            {'latitude': 200, 'longitude': 124.3456},
            format='json',
        )
        self.assertEqual(invalid.status_code, 400)

        updated = self.client.patch(
            '/api/buyers/me/',
            {
                'province': 'Bohol',
                'municipality': 'San Miguel',
                'barangay': 'Corazon',
            },
            format='json',
        )
        self.assertEqual(updated.status_code, 200)
        self.buyer.refresh_from_db()
        self.assertEqual(self.buyer.location_source, 'AUTO')
        self.assertIsNone(self.buyer.latitude)
        geocode.assert_called_once_with(self.buyer, force=True)

    def test_appearance_settings_are_public_and_admin_managed(self):
        public = self.client.get('/api/appearance/')
        self.assertEqual(public.status_code, 200)
        self.assertEqual(public.data['theme_mode'], 'light')
        self.assertEqual(public.data['primary_color'], '#059669')
        self.assertEqual(public.data['font_family'], 'system')
        self.assertEqual(public.data['font_size'], 'medium')
        for field in (
            'sidebar_bg',
            'sidebar_text',
            'sidebar_active_bg',
            'sidebar_active_text',
            'navbar_bg',
            'navbar_text',
            'dashboard_bg',
            'surface_bg',
        ):
            with self.subTest(field=field):
                self.assertEqual(public.data[field], '')

        self._auth(self.worker)
        forbidden = self.client.patch(
            '/api/appearance/',
            {'primary_color': '#123456'},
            format='json',
        )
        self.assertEqual(forbidden.status_code, 403)

        self._auth(self.admin)
        updated = self.client.patch(
            '/api/appearance/',
            {
                'theme_mode': 'dark',
                'primary_color': '#123abc',
                'font_family': 'georgia',
                'font_size': 'large',
                'sidebar_bg': '#0f172a',
                'sidebar_text': '#cbd5e1',
                'sidebar_active_bg': '#1d4ed8',
                'sidebar_active_text': '#ffffff',
                'navbar_bg': '#111827',
                'navbar_text': '#f8fafc',
                'dashboard_bg': '#020617',
                'surface_bg': '#0f172a',
            },
            format='json',
        )
        self.assertEqual(updated.status_code, 200)
        self.assertEqual(updated.data['theme_mode'], 'dark')
        self.assertEqual(updated.data['primary_color'], '#123ABC')
        self.assertEqual(updated.data['sidebar_bg'], '#0F172A')
        self.assertEqual(updated.data['sidebar_text'], '#CBD5E1')
        self.assertEqual(updated.data['sidebar_active_bg'], '#1D4ED8')
        self.assertEqual(updated.data['sidebar_active_text'], '#FFFFFF')
        self.assertEqual(updated.data['navbar_bg'], '#111827')
        self.assertEqual(updated.data['navbar_text'], '#F8FAFC')
        self.assertEqual(updated.data['dashboard_bg'], '#020617')
        self.assertEqual(updated.data['surface_bg'], '#0F172A')
        self.assertEqual(AppearanceSettings.objects.count(), 1)

        self.client.force_authenticate(user=None)
        persisted = self.client.get('/api/appearance/')
        self.assertEqual(persisted.data['theme_mode'], 'dark')
        self.assertEqual(persisted.data['primary_color'], '#123ABC')
        self.assertEqual(persisted.data['font_family'], 'georgia')
        self.assertEqual(persisted.data['font_size'], 'large')
        self.assertEqual(persisted.data['sidebar_bg'], '#0F172A')
        self.assertEqual(persisted.data['surface_bg'], '#0F172A')

        self._auth(self.admin)
        blanked = self.client.patch(
            '/api/appearance/',
            {'sidebar_bg': '', 'surface_bg': ''},
            format='json',
        )
        self.assertEqual(blanked.status_code, 200)
        self.assertEqual(blanked.data['sidebar_bg'], '')
        self.assertEqual(blanked.data['surface_bg'], '')

        for payload in (
            {'theme_mode': 'system'},
            {'primary_color': 'blue'},
            {'primary_color': '#12345'},
            {'sidebar_bg': '#12345'},
            {'sidebar_text': 'slate'},
            {'sidebar_active_bg': '#12345'},
            {'sidebar_active_text': '#12345'},
            {'navbar_bg': '#12345'},
            {'navbar_text': '#12345'},
            {'dashboard_bg': '#12345'},
            {'surface_bg': '#12345'},
            {'font_family': 'comic-sans'},
            {'font_size': 'huge'},
        ):
            with self.subTest(payload=payload):
                response = self.client.patch('/api/appearance/', payload, format='json')
                self.assertEqual(response.status_code, 400)

        reset = self.client.patch(
            '/api/appearance/',
            {
                'theme_mode': 'light',
                'primary_color': '#059669',
                'font_family': 'system',
                'font_size': 'medium',
                'sidebar_bg': '',
                'sidebar_text': '',
                'sidebar_active_bg': '',
                'sidebar_active_text': '',
                'navbar_bg': '',
                'navbar_text': '',
                'dashboard_bg': '',
                'surface_bg': '',
            },
            format='json',
        )
        self.assertEqual(reset.status_code, 200)
        self.assertEqual(reset.data['theme_mode'], 'light')
        self.assertEqual(reset.data['primary_color'], '#059669')
        self.assertEqual(reset.data['dashboard_bg'], '')
        self.assertEqual(reset.data['surface_bg'], '')

    def test_avatar_upload_me_and_delete(self):
        self._auth(self.worker)
        with tempfile.TemporaryDirectory() as media_root:
            with self.settings(MEDIA_ROOT=media_root):
                upload = SimpleUploadedFile(
                    'avatar.png',
                    b'\x89PNG\r\n\x1a\nfake-image',
                    content_type='image/png',
                )
                response = self.client.post(
                    '/api/auth/avatar/',
                    {'avatar': upload},
                    format='multipart',
                )
                self.assertEqual(response.status_code, 200)
                self.assertIn('/media/avatars/', response.data['avatar_url'])

                me = self.client.get('/api/auth/me/')
                self.assertEqual(me.data['avatar_url'], response.data['avatar_url'])
                self.worker.profile.refresh_from_db()
                self.assertTrue(self.worker.profile.avatar.name)

                bad = SimpleUploadedFile(
                    'avatar.png',
                    b'not-an-image',
                    content_type='image/png',
                )
                invalid = self.client.post(
                    '/api/auth/avatar/',
                    {'avatar': bad},
                    format='multipart',
                )
                self.assertEqual(invalid.status_code, 400)

                deleted = self.client.delete('/api/auth/avatar/')
                self.assertEqual(deleted.status_code, 200)
                self.assertIsNone(deleted.data['avatar_url'])
                self.worker.profile.refresh_from_db()
                self.assertFalse(self.worker.profile.avatar)

    def test_private_media_settings_use_one_hour_signed_urls(self):
        from django.conf import settings

        options = settings.S3_STORAGE_OPTIONS
        self.assertTrue(options['querystring_auth'])
        self.assertEqual(options['querystring_expire'], 3600)
        self.assertIsNone(options['default_acl'])
        self.assertIn(
            'private',
            options['object_parameters']['CacheControl'],
        )

    def test_signed_s3_storage_url_uses_one_hour_expiration(self):
        storage = S3Storage(
            access_key='test-access-key',
            secret_key='test-secret-key',
            bucket_name='eggtrack-media',
            endpoint_url='https://example.storage.ap-southeast-1.aws.neon.tech',
            region_name='ap-southeast-1',
            addressing_style='path',
            signature_version='s3v4',
            default_acl=None,
            querystring_auth=True,
            querystring_expire=3600,
            file_overwrite=False,
        )

        url = storage.url('avatars/avatar.png')

        self.assertIn('X-Amz-Expires=3600', url)
        self.assertIn('X-Amz-Signature=', url)
        self.assertIn('X-Amz-Credential=', url)

    def test_signed_media_helper_handles_errors_and_deletes(self):
        class FakeStorage:
            def __init__(self):
                self.deleted = []
                self.fail_url = False

            def url(self, name):
                if self.fail_url:
                    raise ClientError(
                        {'Error': {'Code': 'AccessDenied'}},
                        'GetObject',
                    )
                return f'https://signed.example/{name}?X-Amz-Expires=3600'

            def exists(self, name):
                return True

            def delete(self, name):
                self.deleted.append(name)

        class FakeField:
            def __init__(self, storage, name='avatars/avatar.png'):
                self.storage = storage
                self.name = name

            def delete(self, save=False):
                self.storage.delete(self.name)
                self.name = None

        storage = FakeStorage()
        field = FakeField(storage)

        self.assertEqual(
            signed_media_url(field),
            'https://signed.example/avatars/avatar.png?X-Amz-Expires=3600',
        )
        self.assertTrue(delete_media_file(field))
        self.assertEqual(storage.deleted, ['avatars/avatar.png'])
        self.assertIsNone(signed_media_url(None))
        self.assertIsNone(
            signed_media_url(SimpleNamespace(name='', storage=storage))
        )

        storage.fail_url = True
        self.assertIsNone(
            signed_media_url(
                SimpleNamespace(name='avatars/avatar.png', storage=storage)
            )
        )

    def test_avatar_urls_use_signed_media_helper(self):
        self._auth(self.worker)
        signed_url = 'https://signed.example/avatars/avatar.png?X-Amz-Expires=3600'
        with tempfile.TemporaryDirectory() as media_root:
            with self.settings(MEDIA_ROOT=media_root):
                upload = SimpleUploadedFile(
                    'avatar.png',
                    b'\x89PNG\r\n\x1a\nfake-image',
                    content_type='image/png',
                )
                with patch(
                    'core.views.signed_media_url',
                    return_value=signed_url,
                ):
                    response = self.client.post(
                        '/api/auth/avatar/',
                        {'avatar': upload},
                        format='multipart',
                    )
                self.assertEqual(response.status_code, 200)
                self.assertEqual(response.data['avatar_url'], signed_url)

                with patch(
                    'core.views.signed_media_url',
                    return_value=signed_url,
                ):
                    me = self.client.get('/api/auth/me/')
                self.assertEqual(me.data['avatar_url'], signed_url)

                self.client.force_authenticate(user=None)
                with patch(
                    'core.serializers.signed_media_url',
                    return_value=signed_url,
                ):
                    login = self.client.post(
                        '/api/auth/login/',
                        {
                            'username': 'worker',
                            'password': 'StrongPass123!',
                        },
                        format='json',
                    )
                self.assertEqual(login.status_code, 200)
                self.assertEqual(login.data['user']['avatar_url'], signed_url)

                self.client.force_authenticate(user=None)
                with patch(
                    'core.serializers.signed_media_url',
                    return_value=None,
                ):
                    missing_media_login = self.client.post(
                        '/api/auth/login/',
                        {
                            'username': 'worker',
                            'password': 'StrongPass123!',
                        },
                        format='json',
                    )
                self.assertEqual(missing_media_login.status_code, 200)
                self.assertIsNone(
                    missing_media_login.data['user']['avatar_url']
                )

                self._auth(self.admin)
                with patch(
                    'core.serializers.signed_media_url',
                    return_value=signed_url,
                ):
                    users = self.client.get('/api/users/')
                worker_data = next(
                    user for user in users.data
                    if user['username'] == 'worker'
                )
                self.assertEqual(worker_data['avatar_url'], signed_url)

                self._auth(self.worker)
                with patch(
                    'core.views.delete_media_file',
                    return_value=True,
                ) as delete_mock:
                    deleted = self.client.delete('/api/auth/avatar/')
                self.assertEqual(deleted.status_code, 200)
                self.assertIsNone(deleted.data['avatar_url'])
                delete_mock.assert_called_once()

    def test_delivery_photo_url_signed_and_authorized(self):
        order, delivery = self._approved_delivery()
        signed_url = 'https://signed.example/delivery_proofs/proof.png?X-Amz-Expires=3600'
        upload = SimpleUploadedFile(
            'proof.png',
            b'\x89PNG\r\n\x1a\nfake-image',
            content_type='image/png',
        )

        with tempfile.TemporaryDirectory() as media_root:
            with self.settings(MEDIA_ROOT=media_root):
                with patch(
                    'core.serializers.signed_media_url',
                    return_value=signed_url,
                ):
                    response = self.client.post(
                        f'/api/deliveries/{delivery.id}/mark_delivered/',
                        {'photo_proof': upload},
                        format='multipart',
                    )
                self.assertEqual(response.status_code, 200)
                self.assertEqual(
                    response.data['delivery']['photo_proof'],
                    signed_url,
                )
                self.assertNotIn('signature', response.data['delivery'])
                self.assertNotIn('signature_data', response.data['delivery'])

                with patch(
                    'core.serializers.signed_media_url',
                    return_value=signed_url,
                ):
                    assigned = self.client.get(
                        f'/api/deliveries/{delivery.id}/'
                    )
                self.assertEqual(assigned.status_code, 200)
                self.assertEqual(assigned.data['photo_proof'], signed_url)

                self._auth(self.admin)
                with patch(
                    'core.serializers.signed_media_url',
                    return_value=signed_url,
                ):
                    admin = self.client.get(
                        f'/api/deliveries/{delivery.id}/'
                    )
                self.assertEqual(admin.status_code, 200)
                self.assertEqual(admin.data['photo_proof'], signed_url)

                self._auth(self.worker)
                self.assertEqual(
                    self.client.get(
                        f'/api/deliveries/{delivery.id}/'
                    ).status_code,
                    404,
                )

                self._auth(self.buyer_user)
                self.assertEqual(
                    self.client.get(
                        f'/api/deliveries/{delivery.id}/'
                    ).status_code,
                    404,
                )

    def test_admin_reset_password(self):
        self._auth(self.admin)
        response = self.client.post(
            f'/api/users/{self.worker.id}/reset_password/',
            {'new_password': 'NewStrongPass123!'},
            format='json',
        )
        self.assertEqual(response.status_code, 200)
        self.worker.refresh_from_db()
        self.assertTrue(self.worker.check_password('NewStrongPass123!'))

        weak = self.client.post(
            f'/api/users/{self.worker.id}/reset_password/',
            {'new_password': '123'},
            format='json',
        )
        self.assertEqual(weak.status_code, 400)

        self._auth(self.worker)
        forbidden = self.client.post(
            f'/api/users/{self.admin.id}/reset_password/',
            {'new_password': 'NewStrongPass123!'},
            format='json',
        )
        self.assertEqual(forbidden.status_code, 403)

    def test_admin_backup_zip_contains_data_media_and_hashed_accounts(self):
        self._make_order()
        self._auth(self.admin)
        with tempfile.TemporaryDirectory() as media_root:
            proof_dir = os.path.join(media_root, 'delivery_proofs')
            os.makedirs(proof_dir)
            with open(os.path.join(proof_dir, 'proof.png'), 'wb') as proof:
                proof.write(b'png-data')
            with self.settings(MEDIA_ROOT=media_root):
                response = self.client.get('/api/export/backup/')

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response['Content-Type'], 'application/zip')
        with zipfile.ZipFile(io.BytesIO(response.content)) as archive:
            names = archive.namelist()
            self.assertIn('manifest.json', names)
            self.assertIn('data.json', names)
            self.assertIn('accounts.json', names)
            self.assertIn('csv/orders.csv', names)
            self.assertIn('media/delivery_proofs/proof.png', names)
            self.assertNotIn('.env', names)

            accounts = json.loads(archive.read('accounts.json'))
            admin_account = next(
                account for account in accounts
                if account['username'] == 'admin'
            )
            self.assertTrue(admin_account['password'])
            self.assertNotEqual(admin_account['password'], 'StrongPass123!')

            manifest = json.loads(archive.read('manifest.json'))
            self.assertIn('counts', manifest)
            self.assertGreater(manifest['counts']['orders'], 0)

        self._auth(self.worker)
        forbidden = self.client.get('/api/export/backup/')
        self.assertEqual(forbidden.status_code, 403)

    def test_admin_backup_zip_succeeds_with_missing_media_root(self):
        self._auth(self.admin)
        with tempfile.TemporaryDirectory() as temp_dir:
            missing_media_root = os.path.join(temp_dir, 'missing')
            with self.settings(MEDIA_ROOT=missing_media_root):
                response = self.client.get('/api/export/backup/')

        self.assertEqual(response.status_code, 200)
        with zipfile.ZipFile(io.BytesIO(response.content)) as archive:
            manifest = json.loads(archive.read('manifest.json'))
            self.assertEqual(manifest['media_files'], [])

    def test_admin_backup_zip_reads_private_storage_and_skips_missing_media(self):
        self._auth(self.admin)

        class FakePrivateStorage:
            def listdir(self, path=''):
                if path == '':
                    return (['delivery_proofs'], [])
                if path == 'delivery_proofs':
                    return ([], ['good.png', 'missing.png'])
                raise FileNotFoundError(path)

            def open(self, name, mode='rb'):
                if name == 'delivery_proofs/good.png':
                    return io.BytesIO(b'private-media')
                raise ClientError(
                    {'Error': {'Code': 'NoSuchKey'}},
                    'GetObject',
                )

        with patch(
            'core.export_views.default_storage',
            FakePrivateStorage(),
        ):
            response = self.client.get('/api/export/backup/')

        self.assertEqual(response.status_code, 200)
        with zipfile.ZipFile(io.BytesIO(response.content)) as archive:
            names = archive.namelist()
            self.assertIn('media/delivery_proofs/good.png', names)
            self.assertNotIn('media/delivery_proofs/missing.png', names)
            self.assertEqual(
                archive.read('media/delivery_proofs/good.png'),
                b'private-media',
            )
            manifest = json.loads(archive.read('manifest.json'))
            self.assertEqual(
                manifest['media_files'],
                ['delivery_proofs/good.png'],
            )

    def test_admin_backup_zip_returns_503_when_storage_is_unavailable(self):
        self._auth(self.admin)

        class BrokenStorage:
            def listdir(self, path=''):
                raise ClientError(
                    {'Error': {'Code': 'AccessDenied'}},
                    'ListObjects',
                )

        with patch(
            'core.export_views.default_storage',
            BrokenStorage(),
        ):
            response = self.client.get('/api/export/backup/')

        self.assertEqual(response.status_code, 503)
        self.assertEqual(
            response.json()['error'],
            'Media storage is unavailable',
        )

    def test_media_upload_command_discovers_media_and_legacy_files(self):
        from .management.commands.upload_media_to_storage import iter_local_media

        with tempfile.TemporaryDirectory() as temp_dir:
            base_dir = os.path.join(temp_dir, 'backend')
            media_root = os.path.join(temp_dir, 'media')
            os.makedirs(os.path.join(base_dir, 'delivery_proofs'))
            os.makedirs(os.path.join(media_root, 'avatars'))
            with open(
                os.path.join(base_dir, 'delivery_proofs', 'proof.jpg'),
                'wb',
            ) as proof:
                proof.write(b'proof')
            with open(
                os.path.join(media_root, 'avatars', 'avatar.png'),
                'wb',
            ) as avatar:
                avatar.write(b'avatar')

            with self.settings(BASE_DIR=base_dir, MEDIA_ROOT=media_root):
                keys = [key for key, _ in iter_local_media()]

        self.assertEqual(
            keys,
            ['avatars/avatar.png', 'delivery_proofs/proof.jpg'],
        )

    def test_media_upload_command_uploads_verifies_and_skips_existing(self):
        from django.core.management import call_command
        from .management.commands import upload_media_to_storage as command_module

        class FakeObject:
            def __init__(self, bucket, key):
                self.bucket = bucket
                self.key = key

            def upload_file(self, filename, ExtraArgs=None):
                with open(filename, 'rb') as file_handle:
                    self.bucket.objects[self.key] = file_handle.read()
                self.bucket.extra_args[self.key] = ExtraArgs or {}

        class FakeBucket:
            def __init__(self):
                self.objects = {}
                self.extra_args = {}

            def Object(self, key):
                return FakeObject(self, key)

        class FakeStorage:
            def __init__(self):
                self.bucket = FakeBucket()

            def exists(self, name):
                return name in self.bucket.objects

            def open(self, name, mode='rb'):
                return io.BytesIO(self.bucket.objects[name])

        storage = FakeStorage()
        with tempfile.TemporaryDirectory() as temp_dir:
            base_dir = os.path.join(temp_dir, 'backend')
            media_root = os.path.join(temp_dir, 'media')
            os.makedirs(os.path.join(base_dir, 'delivery_proofs'))
            os.makedirs(os.path.join(media_root, 'avatars'))
            proof_path = os.path.join(base_dir, 'delivery_proofs', 'proof.jpg')
            avatar_path = os.path.join(media_root, 'avatars', 'avatar.png')
            with open(proof_path, 'wb') as proof:
                proof.write(b'proof')
            with open(avatar_path, 'wb') as avatar:
                avatar.write(b'avatar')

            with self.settings(
                BASE_DIR=base_dir,
                MEDIA_ROOT=media_root,
                USE_S3_MEDIA=True,
            ), patch.object(command_module, 'default_storage', storage):
                first_output = io.StringIO()
                call_command('upload_media_to_storage', stdout=first_output)

                self.assertIn('2 uploaded', first_output.getvalue())
                self.assertEqual(
                    storage.bucket.objects['delivery_proofs/proof.jpg'],
                    b'proof',
                )
                self.assertEqual(
                    storage.bucket.objects['avatars/avatar.png'],
                    b'avatar',
                )
                self.assertTrue(
                    storage.bucket.extra_args['delivery_proofs/proof.jpg'][
                        'CacheControl'
                    ].startswith('private,')
                )
                self.assertTrue(os.path.exists(proof_path))

                second_output = io.StringIO()
                call_command('upload_media_to_storage', stdout=second_output)

                self.assertIn('2 skipped', second_output.getvalue())
