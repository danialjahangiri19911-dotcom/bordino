"""«گزارش کارایی»: the performance-test dashboard (performance-testing/dashboard in the repo), shown
inside the admin app to the owners only — signed in with their SMS code like every admin page. It is
a self-contained HTML file shipped with the server (not under /media or /static, so no public URL);
the app shows it in a sandboxed frame."""

from pathlib import Path

from django.conf import settings
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.ops.auth import audit, role_permission

REPORT = Path(__file__).resolve().parent / "reports" / "performance-dashboard.html"


class PerfReportView(APIView):
    permission_classes = (role_permission("owner"),)

    def get(self, request):
        path = Path(getattr(settings, "OPS_PERF_REPORT", REPORT))
        try:
            html = path.read_text(encoding="utf-8")
        except FileNotFoundError:
            return Response({"html": None})
        audit(request, "perf_report_view", "report", "performance")
        return Response({"html": html})
