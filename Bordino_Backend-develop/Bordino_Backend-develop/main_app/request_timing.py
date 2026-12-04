"""One log line per API request: method, path, status and how long the server took (2026-12-04,
owner-approved): until now the live server's logs showed no durations, so slow screens and peak
minutes were invisible. Example: `[INFO] req GET /api/v1/missions/ 200 41ms`.

The Adivery confirmation address carries a secret in its path: masked here (and again by the log
filter in main_app/log_redaction.py)."""

import logging
import re
import time

log = logging.getLogger("request_timing")
SECRET_IN_PATH = re.compile(r"(adivery/)[A-Za-z0-9_-]{8,}")


class RequestTimingMiddleware:
    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        start = time.perf_counter()
        response = self.get_response(request)
        if request.path.startswith("/api/"):
            ms = (time.perf_counter() - start) * 1000
            log.info("req %s %s %s %.0fms", request.method, SECRET_IN_PATH.sub(r"\1<secret>", request.path), response.status_code, ms)
        return response
