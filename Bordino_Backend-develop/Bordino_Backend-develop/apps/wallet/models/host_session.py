from django.db import models
from django.utils.translation import gettext_lazy as _

from apps.django_helper.models.base import AbstractBaseModel


class HostSession(AbstractBaseModel):
    """A paid host session (2026-11-30 pricing): the host's account unlocks a party game's extra features
    for the whole group for a fixed time — Dowr (topics, timer, Bomb mode) or Pantomime (the group's own
    cards, reverse play, timed record). Bought once through the play-charge ledger (its GamePlayCharge is
    the payment and its idempotency key); `expires_at` is the trusted end, set by the server at
    activation. Games are separate: a Dowr session never unlocks Pantomime."""

    class Meta(AbstractBaseModel.Meta):
        verbose_name = _("Host session")
        verbose_name_plural = _("Host sessions")
        indexes = [models.Index(fields=["customer", "game", "expires_at"], name="host_session_active")]

    customer = models.ForeignKey("users.Customer", on_delete=models.PROTECT, related_name="host_sessions")
    game = models.CharField(max_length=20, verbose_name=_("Game"))
    charge = models.OneToOneField("wallet.GamePlayCharge", on_delete=models.PROTECT, related_name="host_session")
    expires_at = models.DateTimeField(verbose_name=_("Expires at"))

    def __str__(self):
        return f"{self.game} host session until {self.expires_at:%Y-%m-%d %H:%M}"
