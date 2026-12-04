from rest_framework import serializers

from apps.django_helper.drf.serializers import BaseModelSerializer
from apps.users import avatars
from apps.users.models.customer import Customer


class CustomerProfileSerializer(BaseModelSerializer):
    daily_usage_minutes = serializers.SlugRelatedField(
        read_only=True, slug_field="usage_duration_per_day"
    )
    signup_reasons = serializers.SlugRelatedField(many=True, read_only=True, slug_field="reason")
    favorite_categories = serializers.SlugRelatedField(many=True, read_only=True, slug_field="name")
    username = serializers.CharField(source="user.username", read_only=True)
    phone_number = serializers.CharField(source="user.phone_number", read_only=True)
    # The photo, or else the avatar (2026-12-01): always a picture to show.
    image_url = serializers.SerializerMethodField(read_only=True)
    has_photo = serializers.SerializerMethodField(read_only=True)
    avatar = serializers.SerializerMethodField(read_only=True)
    avatar_chosen = serializers.SerializerMethodField(read_only=True)
    consecutive_active_days = serializers.CharField(read_only=True)
    max_consecutive_days = serializers.CharField(read_only=True)
    referral_code = serializers.CharField(read_only=True)
    referral_count = serializers.IntegerField(read_only=True)
    # Every ticket the player has ever held (all lotteries): the ticket badges stay earned when a
    # new lottery starts.
    tickets_total = serializers.SerializerMethodField(read_only=True)

    class Meta:
        model = Customer
        fields = (
            "username",
            "phone_number",
            "gender",
            "birthdate",
            "registration_step",
            "consecutive_active_days",
            "max_consecutive_days",
            "last_active_date",
            "daily_usage_minutes",
            "signup_reasons",
            "favorite_categories",
            "image_url",
            "has_photo",
            "avatar",
            "avatar_chosen",
            "referral_code",
            "referral_count",
            "tickets_total",
        )

    def get_tickets_total(self, obj) -> int:
        from apps.lottery.models.ticket import Ticket

        return Ticket.objects.filter(customer=obj).count()

    def get_image_url(self, obj):
        return avatars.picture_url(obj, self.context.get("request"))

    def get_has_photo(self, obj) -> bool:
        return avatars.has_photo(obj)

    def get_avatar(self, obj) -> str:
        return avatars.avatar_for(obj)

    def get_avatar_chosen(self, obj) -> bool:
        return obj.avatar in avatars.ALL

    def to_representation(self, instance):
        # Load the related rows first, then build the answer once (2026-12-04: it was built, thrown
        # away and built again whenever the profile came without them, i.e. on every GET).
        if not hasattr(instance, "_prefetched_objects_cache"):
            instance = (
                Customer.objects.select_related("user", "daily_usage_minutes")
                .prefetch_related("signup_reasons", "favorite_categories")
                .get(pk=instance.pk)
            )
        return super().to_representation(instance)
