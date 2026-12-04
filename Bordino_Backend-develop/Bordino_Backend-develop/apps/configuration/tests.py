"""2026-12-04: settings that are set nowhere are cached too (no database read per request), while a
saved setting still applies at once; the request-timing log line; the profile answer built once."""

import logging

from django.core.cache import cache
from django.db import connection
from django.test import TestCase, override_settings
from django.test.utils import CaptureQueriesContext

from apps.configuration.models.system_configuration import SystemConfiguration

LOCMEM = {"default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache"}}


@override_settings(CACHES=LOCMEM)
class MissingSettingCacheTests(TestCase):
    def setUp(self):
        cache.clear()

    def test_a_setting_set_nowhere_is_read_from_the_database_once(self):
        self.assertEqual(SystemConfiguration.objects.get("NOT_SET_ANYWHERE_X", 7), 7)
        with CaptureQueriesContext(connection) as q:
            for _ in range(5):
                self.assertEqual(SystemConfiguration.objects.get("NOT_SET_ANYWHERE_X", 7), 7)
        self.assertEqual(len(q), 0, [x["sql"] for x in q.captured_queries])

    def test_saving_the_setting_applies_at_once(self):
        self.assertEqual(SystemConfiguration.objects.get("NOT_SET_ANYWHERE_Y", 7), 7)  # cached as missing
        row = SystemConfiguration(key="NOT_SET_ANYWHERE_Y", value="12")
        if hasattr(SystemConfiguration, "value_type"):
            row.value_type = "int"
        row.save()
        self.assertEqual(SystemConfiguration.objects.get("NOT_SET_ANYWHERE_Y", 7), 12)
        row.delete()
        self.assertEqual(SystemConfiguration.objects.get("NOT_SET_ANYWHERE_Y", 7), 7)


class RequestTimingTests(TestCase):
    def test_one_line_per_api_request_with_the_secret_masked(self):
        with self.assertLogs("request_timing", level=logging.INFO) as logs:
            self.client.get("/api/v1/wallet/ad-reward/adivery/abcdefghijklmnopqrstuvwxyz123456/")
            self.client.get("/api/v1/games/chicken/config/")
        text = "\n".join(logs.output)
        self.assertIn("/api/v1/wallet/ad-reward/adivery/<secret>/", text)
        self.assertNotIn("abcdefghijklmnopqrstuvwxyz123456", text)
        self.assertRegex(text, r"req GET /api/v1/games/chicken/config/ 401 \d+ms")
