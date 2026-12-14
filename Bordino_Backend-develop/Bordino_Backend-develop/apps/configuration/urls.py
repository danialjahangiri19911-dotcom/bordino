from django.urls import include, path
from rest_framework.routers import DefaultRouter

from apps.configuration.views.app_version import AppVersionView
from apps.configuration.views.game import GameConfigurationCRUDView

router = DefaultRouter()
router.register(
    "api/v1/game/configuration",
    GameConfigurationCRUDView,
    basename="game-configuration",
)

urlpatterns = [
    path("api/v1/app/version/", AppVersionView.as_view(), name="app-version"),
    path("", include(router.urls)),
]
