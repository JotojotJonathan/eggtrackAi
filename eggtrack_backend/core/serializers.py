from rest_framework import serializers
from .models import (
    AppearanceSettings, Buyer, DeliveryRating, Production, ProductionSizeCount,
    Order, Payment, Delivery, Alert, AIForecast, UserProfile, Inventory,
    InventoryItem, EggPrice, StockLog, EGGS_PER_TRAY,
)
from django.contrib.auth.models import User
from rest_framework_simplejwt.serializers import TokenObtainPairSerializer

from .media_service import signed_media_url
from .pricing import get_order_unit_price
from .validators import (
    PHONE_NUMBER_ERROR,
    is_valid_phone_number,
    normalize_phone_number,
)


class SignedImageField(serializers.ImageField):
    def to_representation(self, value):
        return signed_media_url(value)


class BuyerSerializer(serializers.ModelSerializer):
    full_address = serializers.ReadOnlyField()
    
    class Meta:
        model = Buyer
        fields = '__all__'
        read_only_fields = ['user', 'location_source']

    def validate_phone(self, value):
        phone = normalize_phone_number(value)
        if not is_valid_phone_number(phone):
            raise serializers.ValidationError(PHONE_NUMBER_ERROR)
        return phone


class ProductionSizeCountSerializer(serializers.ModelSerializer):
    egg_size_display = serializers.CharField(source='get_egg_size_display', read_only=True)
    grade_display = serializers.CharField(source='get_grade_display', read_only=True)

    class Meta:
        model = ProductionSizeCount
        fields = '__all__'
        read_only_fields = ['production']


class ProductionSerializer(serializers.ModelSerializer):
    production_rate = serializers.ReadOnlyField()
    recorded_by_name = serializers.CharField(source='recorded_by.username', read_only=True)
    size_counts = ProductionSizeCountSerializer(many=True, required=False)
    
    class Meta:
        model = Production
        fields = '__all__'
        extra_kwargs = {
            'recorded_by': {'required': False, 'allow_null': True},
            'total_eggs': {'required': False},
            'good_eggs': {'required': False},
        }

    def validate(self, attrs):
        if 'size_counts' not in attrs and self.instance is None:
            for field in ('total_eggs', 'good_eggs'):
                if field not in attrs:
                    raise serializers.ValidationError(
                        {field: 'This field is required.'}
                    )
        return attrs

    def validate_size_counts(self, value):
        seen = set()
        for row in value:
            key = (row.get('egg_size'), row.get('grade'))
            if key in seen:
                raise serializers.ValidationError(
                    'Duplicate egg size and grade rows are not allowed'
                )
            seen.add(key)
        return value

    def _derive_totals(self, size_counts):
        totals = {'GOOD': 0, 'DIRTY': 0, 'BROKEN': 0}
        for row in size_counts:
            grade = row.get('grade')
            totals[grade] = totals.get(grade, 0) + int(row.get('count') or 0)
        return {
            'total_eggs': sum(totals.values()),
            'good_eggs': totals.get('GOOD', 0),
            'dirty_eggs': totals.get('DIRTY', 0),
            'broken_eggs': totals.get('BROKEN', 0),
        }

    def _existing_size_counts(self, production):
        return [
            {'egg_size': row.egg_size, 'grade': row.grade, 'count': row.count}
            for row in production.size_counts.all()
        ]

    def create(self, validated_data):
        size_counts = validated_data.pop('size_counts', None)
        if size_counts is not None:
            validated_data.update(self._derive_totals(size_counts))

        production = Production.objects.create(**validated_data)

        if size_counts:
            ProductionSizeCount.objects.bulk_create([
                ProductionSizeCount(production=production, **row)
                for row in size_counts
            ])
        return production

    def update(self, instance, validated_data):
        size_counts = validated_data.pop('size_counts', None)

        if size_counts is not None:
            validated_data.update(self._derive_totals(size_counts))
        elif instance.size_counts.exists():
            validated_data.update(
                self._derive_totals(self._existing_size_counts(instance))
            )

        production = super().update(instance, validated_data)

        if size_counts is not None:
            production.size_counts.all().delete()
            if size_counts:
                ProductionSizeCount.objects.bulk_create([
                    ProductionSizeCount(production=production, **row)
                    for row in size_counts
                ])
        return production


class PaymentSummarySerializer(serializers.ModelSerializer):
    method_display = serializers.CharField(source='get_method_display', read_only=True)
    recorded_by_name = serializers.CharField(source='recorded_by.username', read_only=True)

    class Meta:
        model = Payment
        fields = [
            'id', 'order', 'amount', 'method', 'method_display', 'reference',
            'paid_at', 'recorded_by', 'recorded_by_name', 'created_at',
        ]


class PaymentSerializer(serializers.ModelSerializer):
    order_number = serializers.CharField(source='order.order_number', read_only=True)
    method_display = serializers.CharField(source='get_method_display', read_only=True)
    recorded_by_name = serializers.CharField(source='recorded_by.username', read_only=True)

    class Meta:
        model = Payment
        fields = '__all__'


class OrderSerializer(serializers.ModelSerializer):
    buyer_name = serializers.CharField(source='buyer.name', read_only=True)
    buyer_email = serializers.CharField(source='buyer.email', read_only=True)
    buyer_phone = serializers.CharField(source='buyer.phone', read_only=True)
    buyer_lat = serializers.FloatField(source='buyer.latitude', read_only=True)
    buyer_lng = serializers.FloatField(source='buyer.longitude', read_only=True)
    buyer_address = serializers.CharField(source='buyer.full_address', read_only=True)
    buyer_location_source = serializers.CharField(source='buyer.location_source', read_only=True)
    total_amount = serializers.ReadOnlyField()
    balance = serializers.ReadOnlyField()
    payments = PaymentSummarySerializer(many=True, read_only=True)
    quantity_trays = serializers.SerializerMethodField()
    egg_size_display = serializers.CharField(source='get_egg_size_display', read_only=True)
    egg_type_display = serializers.CharField(source='get_egg_type_display', read_only=True)
    status_display = serializers.CharField(source='get_status_display', read_only=True)
    payment_status_display = serializers.CharField(source='get_payment_status_display', read_only=True)
    payment_method_display = serializers.CharField(source='get_payment_method_display', read_only=True)

    class Meta:
        model = Order
        fields = '__all__'
        read_only_fields = [
            'order_number',
            'quantity_eggs',
            'price_per_egg',
            'total_amount',
            'status',
            'payment_status',
            'payment_reference',
            'amount_paid',
            'cancellation_reason',
            'cancelled_at',
            'cancelled_by',
        ]

    def validate_quantity(self, value):
        if value is None or value <= 0:
            raise serializers.ValidationError('Quantity must be greater than zero')
        return value

    def validate(self, attrs):
        if self.instance is None and not attrs.get('quantity'):
            raise serializers.ValidationError({'quantity': 'Quantity is required'})
        price_fields = ('egg_size', 'egg_type', 'is_tray')
        if self.instance is None or any(field in attrs for field in price_fields):
            egg_size = attrs.get('egg_size', getattr(self.instance, 'egg_size', 'MEDIUM'))
            egg_type = attrs.get('egg_type', getattr(self.instance, 'egg_type', 'GOOD'))
            is_tray = attrs.get('is_tray', getattr(self.instance, 'is_tray', False))
            attrs['price_per_egg'] = get_order_unit_price(
                egg_size, egg_type, is_tray=is_tray
            )
        return attrs

    def get_quantity_trays(self, obj):
        if not EGGS_PER_TRAY:
            return 0
        return round((obj.quantity_eggs or 0) / EGGS_PER_TRAY, 2)


class AlertSerializer(serializers.ModelSerializer):
    class Meta:
        model = Alert
        fields = '__all__'


class AIForecastSerializer(serializers.ModelSerializer):
    accuracy = serializers.ReadOnlyField()

    class Meta:
        model = AIForecast
        fields = '__all__'


class InventoryItemSerializer(serializers.ModelSerializer):
    egg_size_display = serializers.CharField(source='get_egg_size_display', read_only=True)
    grade_display = serializers.CharField(source='get_grade_display', read_only=True)
    total_eggs = serializers.SerializerMethodField()

    class Meta:
        model = InventoryItem
        fields = '__all__'

    def get_total_eggs(self, obj):
        return (
            (obj.available_eggs or 0)
            + (obj.reserved_eggs or 0)
            + (obj.sold_eggs or 0)
            + (obj.spoiled_eggs or 0)
        )


class InventorySerializer(serializers.ModelSerializer):
    items = InventoryItemSerializer(many=True, read_only=True)
    total_eggs = serializers.ReadOnlyField()

    class Meta:
        model = Inventory
        fields = '__all__'


class EggPriceSerializer(serializers.ModelSerializer):
    egg_size_display = serializers.CharField(source='get_egg_size_display', read_only=True)

    class Meta:
        model = EggPrice
        fields = '__all__'


class StockLogSerializer(serializers.ModelSerializer):
    action_display = serializers.CharField(source='get_action_display', read_only=True)
    egg_size_display = serializers.CharField(source='get_egg_size_display', read_only=True)
    grade_display = serializers.CharField(source='get_grade_display', read_only=True)
    inventory_date = serializers.DateField(source='inventory.date', read_only=True)

    class Meta:
        model = StockLog
        fields = '__all__'


class UserSerializer(serializers.ModelSerializer):
    role = serializers.SerializerMethodField()
    phone = serializers.SerializerMethodField()
    avatar_url = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = [
            'id',
            'username',
            'email',
            'first_name',
            'last_name',
            'role',
            'phone',
            'avatar_url',
        ]
        read_only_fields = ['role']

    def get_role(self, obj):
        profile = getattr(obj, 'profile', None)
        return profile.role if profile else 'WORKER'

    def get_phone(self, obj):
        profile = getattr(obj, 'profile', None)
        return profile.phone if profile else ''

    def get_avatar_url(self, obj):
        profile = getattr(obj, 'profile', None)
        if profile and profile.avatar:
            return signed_media_url(profile.avatar)
        return None


class CustomTokenObtainPairSerializer(TokenObtainPairSerializer):
    @classmethod
    def get_token(cls, user):
        token = super().get_token(user)

        # Add custom claims
        token['username'] = user.username
        token['role'] = (
            user.profile.role
            if hasattr(user, 'profile')
            else 'WORKER'
        )

        return token

    def validate(self, attrs):
        data = super().validate(attrs)

        # Add user info to response
        profile = getattr(self.user, 'profile', None)
        data['user'] = {
            'id': self.user.id,
            'username': self.user.username,
            'email': self.user.email,
            'role': profile.role if profile else 'WORKER',
            'avatar_url': (
                signed_media_url(profile.avatar)
                if profile and profile.avatar
                else None
            ),
        }


        return data

class DeliverySerializer(serializers.ModelSerializer):
    order_number = serializers.CharField(source='order.order_number', read_only=True)
    order_buyer = serializers.CharField(source='order.buyer.name', read_only=True)
    order_address = serializers.CharField(source='order.buyer.full_address', read_only=True)
    order_phone = serializers.CharField(source='order.buyer.phone', read_only=True)
    order_quantity = serializers.IntegerField(source='order.quantity', read_only=True)
    order_quantity_eggs = serializers.IntegerField(source='order.quantity_eggs', read_only=True)
    order_egg_size = serializers.CharField(source='order.egg_size', read_only=True)
    order_egg_type = serializers.CharField(source='order.egg_type', read_only=True)
    order_is_tray = serializers.BooleanField(source='order.is_tray', read_only=True)
    is_tray = serializers.BooleanField(source='order.is_tray', read_only=True)
    buyer_lat = serializers.FloatField(source='order.buyer.latitude', read_only=True)
    buyer_lng = serializers.FloatField(source='order.buyer.longitude', read_only=True)
    buyer_id = serializers.IntegerField(source='order.buyer_id', read_only=True)
    buyer_location_source = serializers.CharField(source='order.buyer.location_source', read_only=True)
    order_cancellation_reason = serializers.CharField(source='order.cancellation_reason', read_only=True)
    staff_name = serializers.CharField(source='delivery_staff.username', read_only=True)
    order_total_amount = serializers.DecimalField(
        source='order.total_amount', max_digits=10, decimal_places=2, read_only=True
    )
    order_amount_paid = serializers.DecimalField(
        source='order.amount_paid', max_digits=10, decimal_places=2, read_only=True
    )
    order_balance = serializers.DecimalField(
        source='order.balance', max_digits=10, decimal_places=2, read_only=True
    )
    order_payment_status = serializers.CharField(source='order.payment_status', read_only=True)
    order_payment_method = serializers.CharField(source='order.payment_method', read_only=True)
    order_payment_reference = serializers.CharField(source='order.payment_reference', read_only=True)
    order_payments = PaymentSummarySerializer(source='order.payments', many=True, read_only=True)
    photo_proof = SignedImageField(required=False, allow_null=True)

    class Meta:
        model = Delivery
        exclude = ['signature', 'signature_data']
        extra_kwargs = {
            'delivery_staff': {'required': False, 'allow_null': True},
        }


class DeliveryRatingSerializer(serializers.ModelSerializer):
    buyer_name = serializers.CharField(source='buyer.name', read_only=True)
    order_id = serializers.IntegerField(source='delivery.order.id', read_only=True)

    class Meta:
        model = DeliveryRating
        fields = '__all__'

    def validate_rating(self, value):
        if value is None or value < 1 or value > 5:
            raise serializers.ValidationError('Rating must be between 1 and 5')
        return value


class AppearanceSettingsSerializer(serializers.ModelSerializer):
    COLOR_FIELDS = (
        'primary_color',
        'sidebar_bg',
        'sidebar_text',
        'sidebar_active_bg',
        'sidebar_active_text',
        'navbar_bg',
        'navbar_text',
        'dashboard_bg',
        'surface_bg',
    )

    primary_color = serializers.RegexField(
        r'^#[0-9A-Fa-f]{6}$',
        error_messages={
            'invalid': 'Primary color must be a valid 6-digit HEX color',
        },
    )
    sidebar_bg = serializers.RegexField(
        r'^#[0-9A-Fa-f]{6}$',
        allow_blank=True,
        required=False,
        error_messages={'invalid': 'Sidebar background must be a valid 6-digit HEX color'},
    )
    sidebar_text = serializers.RegexField(
        r'^#[0-9A-Fa-f]{6}$',
        allow_blank=True,
        required=False,
        error_messages={'invalid': 'Sidebar text must be a valid 6-digit HEX color'},
    )
    sidebar_active_bg = serializers.RegexField(
        r'^#[0-9A-Fa-f]{6}$',
        allow_blank=True,
        required=False,
        error_messages={'invalid': 'Sidebar active background must be a valid 6-digit HEX color'},
    )
    sidebar_active_text = serializers.RegexField(
        r'^#[0-9A-Fa-f]{6}$',
        allow_blank=True,
        required=False,
        error_messages={'invalid': 'Sidebar active text must be a valid 6-digit HEX color'},
    )
    navbar_bg = serializers.RegexField(
        r'^#[0-9A-Fa-f]{6}$',
        allow_blank=True,
        required=False,
        error_messages={'invalid': 'Navbar background must be a valid 6-digit HEX color'},
    )
    navbar_text = serializers.RegexField(
        r'^#[0-9A-Fa-f]{6}$',
        allow_blank=True,
        required=False,
        error_messages={'invalid': 'Navbar text must be a valid 6-digit HEX color'},
    )
    dashboard_bg = serializers.RegexField(
        r'^#[0-9A-Fa-f]{6}$',
        allow_blank=True,
        required=False,
        error_messages={'invalid': 'Dashboard background must be a valid 6-digit HEX color'},
    )
    surface_bg = serializers.RegexField(
        r'^#[0-9A-Fa-f]{6}$',
        allow_blank=True,
        required=False,
        error_messages={'invalid': 'Card surface must be a valid 6-digit HEX color'},
    )

    class Meta:
        model = AppearanceSettings
        fields = [
            'id',
            'theme_mode',
            'primary_color',
            'font_family',
            'font_size',
            'sidebar_bg',
            'sidebar_text',
            'sidebar_active_bg',
            'sidebar_active_text',
            'navbar_bg',
            'navbar_text',
            'dashboard_bg',
            'surface_bg',
            'updated_at',
        ]
        read_only_fields = ['id', 'updated_at']

    def validate(self, attrs):
        for field in self.COLOR_FIELDS:
            value = attrs.get(field)
            if value:
                attrs[field] = value.upper()
        return attrs