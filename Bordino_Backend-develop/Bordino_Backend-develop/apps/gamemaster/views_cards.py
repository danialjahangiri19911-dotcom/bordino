"""«کارت پستال» API (cards.py): the maker's cards (signed in, Game Master open to them) and a card's
public page by its link (no sign-in)."""

from rest_framework import status
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.throttling import SimpleRateThrottle
from rest_framework.views import APIView

from drf_spectacular.utils import extend_schema

from apps.gamemaster import cards, services
from apps.gamemaster.views import GmThrottle, GmUploadThrottle, _error

TAGS = ["Game Master cards"]


class CardOpenThrottle(SimpleRateThrottle):
    """Opening cards by link: per address, signed in or not (a link is the only key)."""

    scope = "gm_card_open"
    rate = "60/min"

    def get_cache_key(self, request, view):
        return self.cache_format % {"scope": self.scope, "ident": self.get_ident(request)}


class CardCatalogView(APIView):
    permission_classes = (IsAuthenticated,)

    @extend_schema(tags=TAGS, summary="Occasions, templates and the questions of a card")
    def get(self, request):
        try:
            services.creator(request.user)
        except services.GameMasterError as exc:
            return _error(exc)
        return Response(cards.catalog(request.user))


class CardsView(APIView):
    permission_classes = (IsAuthenticated,)
    throttle_classes = (GmThrottle,)

    @extend_schema(tags=TAGS, summary="My open cards")
    def get(self, request):
        try:
            mine = cards.my_cards(request.user)
        except services.GameMasterError as exc:
            return _error(exc)
        return Response({"cards": [cards.owner_payload(c) for c in mine]})

    @extend_schema(tags=TAGS, summary="Make a card")
    def post(self, request):
        try:
            card = cards.create_card(request.user, request.data)
        except services.GameMasterError as exc:
            return _error(exc)
        return Response({"card": cards.owner_payload(card)}, status=status.HTTP_201_CREATED)


class CardView(APIView):
    permission_classes = (IsAuthenticated,)
    throttle_classes = (GmThrottle,)

    @extend_schema(tags=TAGS, summary="One of my cards")
    def get(self, request, card_id):
        try:
            card = cards.owned(request.user, card_id)
        except services.GameMasterError as exc:
            return _error(exc)
        return Response({"card": cards.owner_payload(card)})

    @extend_schema(tags=TAGS, summary="Change a card's texts, photos, voice or look")
    def patch(self, request, card_id):
        try:
            card = cards.update_card(request.user, card_id, request.data)
        except services.GameMasterError as exc:
            return _error(exc)
        return Response({"card": cards.owner_payload(card)})

    @extend_schema(tags=TAGS, summary="Delete a card and everything only it used (cannot be undone)")
    def delete(self, request, card_id):
        try:
            cards.delete_card(request.user, card_id)
        except services.GameMasterError as exc:
            return _error(exc)
        return Response(status=status.HTTP_204_NO_CONTENT)


class CardAiView(APIView):
    permission_classes = (IsAuthenticated,)
    throttle_classes = (GmThrottle,)

    @extend_schema(tags=TAGS, summary="Write the card's texts again with the AI writer")
    def post(self, request, card_id):
        try:
            card = cards.ai_again(request.user, card_id)
        except services.GameMasterError as exc:
            return _error(exc)
        return Response({"card": cards.owner_payload(card)})


class CardVoiceView(APIView):
    permission_classes = (IsAuthenticated,)
    throttle_classes = (GmUploadThrottle,)
    parser_classes = (MultiPartParser, FormParser, JSONParser)

    @extend_schema(tags=TAGS, summary="Upload a voice note (≤ 1 minute) or, with role=music, a song to trim for a card")
    def post(self, request):
        role = "music" if request.data.get("role") == "music" else "voice"
        try:
            voice = cards.upload_voice(request.user, request.FILES.get("audio"), request.data.get("seconds"), role=role)
        except services.GameMasterError as exc:
            return _error(exc)
        return Response({"id": str(voice.pk), "url": voice.file.url, "seconds": voice.seconds, "role": voice.role}, status=status.HTTP_201_CREATED)


class CardOpenView(APIView):
    """A card by its link: what the receiver sees. No sign-in."""

    permission_classes = (AllowAny,)
    throttle_classes = (CardOpenThrottle,)

    @extend_schema(tags=TAGS, summary="Open a card by its link")
    def get(self, request, token):
        try:
            visitor = f"{CardOpenThrottle().get_ident(request)}|{request.META.get('HTTP_USER_AGENT', '')[:200]}"
            card = cards.open_card(token, request.user, visitor)
            response = Response({"card": cards.public_payload(card)})
        except services.GameMasterError as exc:
            response = _error(exc)
        # (2026-12-14) never kept by a browser or proxy: a card is private, and a 404/410 is otherwise
        # cacheable, so a link switched on again or a deleted card would show the old answer
        response["Cache-Control"] = "no-store, private"
        return response
