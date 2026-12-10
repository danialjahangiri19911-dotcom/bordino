from rest_framework import status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from drf_spectacular.utils import extend_schema

from django.db import IntegrityError, transaction

from apps.entertainment.models.fortune_reading import FortuneReading, FortuneSeen
from apps.entertainment.serializers.fortune_reading import FortuneReadingSerializer


class RandomFortuneReadingView(APIView):
    permission_classes = (IsAuthenticated,)

    @extend_schema(
        tags=["entertainment"],
        summary="Get Random Fortune Reading",
        description="Returns a random fortune reading record.",
        responses={
            200: FortuneReadingSerializer,
            404: {"type": "object", "properties": {"detail": {"type": "string"}}},
        },
        operation_id="get_random_fortune_reading",
    )
    def get(self, request):
        fortune_reading = self.pick(getattr(request.user, "customer", None))

        if not fortune_reading:
            return Response(
                {"detail": "No fortune reading records found."},
                status=status.HTTP_404_NOT_FOUND,
            )

        serializer = FortuneReadingSerializer(fortune_reading, context={"request": request})
        return Response(serializer.data, status=status.HTTP_200_OK)

    @staticmethod
    def pick(customer):
        """A ghazal this player has not been given in this round, at random. Once they have had all of
        them a new round starts, never with the one just shown. (A pure random draw from 495 repeats
        within ~27 fortunes half the time; this repeats nothing until the whole Divan has come up.)"""
        readings = FortuneReading.objects.all()
        if customer is None:
            return readings.order_by("?").first()
        seen = FortuneSeen.objects.filter(customer=customer)
        pick = readings.exclude(id__in=seen.values("reading_id")).order_by("?").first()
        if pick is None:
            last = seen.order_by("-create_time").values_list("reading_id", flat=True).first()
            seen.delete()
            pick = readings.exclude(id=last).order_by("?").first() or readings.order_by("?").first()
        if pick is not None:
            try:
                with transaction.atomic():
                    FortuneSeen.objects.get_or_create(customer=customer, reading=pick)
            except IntegrityError:
                pass  # (the same pick recorded by a second tap at the same moment)
        return pick
