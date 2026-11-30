"""Host sessions (2026-11-30 pricing): GET the game's session and offer; POST buys it (idempotent by
request_id; while one is active nothing is charged). See apps.wallet.services.host_session."""
from django.core.exceptions import ValidationError
from rest_framework import serializers, status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.wallet.services import host_session


class HostSessionPurchaseSerializer(serializers.Serializer):
    request_id = serializers.CharField(max_length=64, allow_blank=False)


def _message(err: ValidationError) -> str:
    return err.messages[0] if getattr(err, "messages", None) else str(err)


class HostSessionView(APIView):
    permission_classes = (IsAuthenticated,)

    def get(self, request, game: str):
        if game not in host_session.PRICE_NAMES:
            return Response({"detail": "unknown game"}, status=status.HTTP_404_NOT_FOUND)
        return Response(host_session.payload(request.user.customer, game))

    def post(self, request, game: str):
        if game not in host_session.PRICE_NAMES:
            return Response({"detail": "unknown game"}, status=status.HTTP_404_NOT_FOUND)
        serializer = HostSessionPurchaseSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            result = host_session.purchase(request.user, game, serializer.validated_data["request_id"])
        except ValidationError as err:
            return Response({"detail": _message(err)}, status=status.HTTP_400_BAD_REQUEST)
        body = host_session.payload(request.user.customer, game)
        body.update({"charged": result.charged, "new_amount": result.new_amount})
        return Response(body)
