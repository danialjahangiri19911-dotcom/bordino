"""«نسخهٔ اپ» (2026-12-14): which Android app versions the server still accepts. An app older than the
minimum shows a full-screen «باید اپ رو به‌روز کنی» page (nothing else opens); one older than the
newest gets a notice it can put off. Set in «بردینو ادمین» › تنظیمات › اپ اندروید. The copy from Cafe
Bazaar has its own pair (Bazaar may publish a version later); left empty, it follows the main one."""

import re

from drf_spectacular.utils import extend_schema
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.configuration.models.system_configuration import SystemConfiguration

DEFAULTS = {
    "APP_LATEST_VERSION": "1.9",
    "APP_MIN_VERSION": "",
    "APP_LATEST_VERSION_BAZAAR": "",
    "APP_MIN_VERSION_BAZAAR": "",
    "APP_UPDATE_NOTE": "",
}
VERSION = re.compile(r"^\d{1,3}(\.\d{1,3}){0,2}$")


def clean(value) -> str:
    """A version as «1.9» / «1.10» / «2.0.1», or "" (not set, or not a version)."""
    text = str(value if value is not None else "").strip().translate(str.maketrans("۰۱۲۳۴۵۶۷۸۹٫", "0123456789."))
    return text if VERSION.match(text) else ""


def setting(key: str) -> str:
    return SystemConfiguration.objects.get(key, DEFAULTS[key])


def versions() -> dict:
    latest, low = clean(setting("APP_LATEST_VERSION")), clean(setting("APP_MIN_VERSION"))
    return {
        "latest": latest or None,
        "min": low or None,
        "bazaar": {
            "latest": clean(setting("APP_LATEST_VERSION_BAZAAR")) or latest or None,
            "min": clean(setting("APP_MIN_VERSION_BAZAAR")) or low or None,
        },
        "note": str(setting("APP_UPDATE_NOTE") or "").strip()[:300],
    }


class AppVersionView(APIView):
    """The app versions in use. No sign-in (and an old or broken sign-in never stands in the way)."""

    permission_classes = (AllowAny,)
    authentication_classes = ()

    @extend_schema(tags=["App"], summary="Newest and minimum Android app versions")
    def get(self, request):
        return Response(versions())
