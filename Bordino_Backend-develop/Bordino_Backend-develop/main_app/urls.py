from django.conf import settings
from django.conf.urls.static import static
from django.contrib import admin
from django.urls import include, path

from apps.user_management.admin_otp import admin_otp_login

# Must run before admin.site.urls is evaluated: AdminSite.get_urls() routes
# admin/login/ to whatever self.login is at that moment.
if not settings.ADMIN_PASSWORD_LOGIN:
    admin.site.login = admin_otp_login

urlpatterns = [
    path("admin/", admin.site.urls),
]
if settings.DEBUG:
    urlpatterns += [path("silk/", include("silk.urls", namespace="silk"))]
# The API description (/schema/, /swagger/, /redoc/) only off the live server (2026-12-04, security
# review F1): public, it handed anyone a map of every endpoint, the admin ones included.
if settings.DEBUG or settings.ENVIRONMENT != "prod":
    urlpatterns += [path("", include("apps.django_helper.swagger.urls"))]
urlpatterns += [
    path("", include("apps.user_management.urls")),
    path("", include("apps.wallet.urls")),
    path("", include("apps.lottery.urls")),
    path("", include("apps.entertainment.urls")),
    path("", include("apps.configuration.urls")),
    path("", include("apps.crash.urls")),
    path("", include("apps.notifications.urls")),
    path("", include("apps.missions.urls")),
    path("", include("apps.pantomime.urls")),
    path("", include("apps.gamemaster.urls")),
    path("", include("apps.ops.urls")),
    path("", include("apps.dowr.urls")),
    path("", include("apps.spy.urls")),
    path("", include("apps.coins.urls")),
    path("", include("apps.clientlog.urls")),
]

if settings.DEBUG:
    from django.urls import re_path

    from main_app.media_serve import serve_media_with_range

    urlpatterns += static(settings.STATIC_URL, document_root=settings.STATIC_ROOT)
    # Range-capable media serving so the browser can seek in audio/video.
    urlpatterns += [
        re_path(
            r"^media/(?P<path>.*)$",
            serve_media_with_range,
            {"document_root": settings.MEDIA_ROOT},
        ),
    ]
