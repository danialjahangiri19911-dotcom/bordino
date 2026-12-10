from django.db import models
from django.utils.translation import gettext_lazy as _

from apps.django_helper.models.base import AbstractBaseModel


class FortuneReading(AbstractBaseModel):
    class ReadingType(models.TextChoices):
        HAFEZ = "hafez", _("Hafez")
        # Add more types as needed in the future
        # TAROT = "tarot", _("Tarot")
        # COIN = "coin", _("Coin Reading")

    type = models.CharField(
        verbose_name=_("Type"),
        max_length=50,
        choices=ReadingType.choices,
        default=ReadingType.HAFEZ,
    )
    question = models.TextField(
        verbose_name=_("Question"),
        blank=True,
        null=True,
        help_text=_("The question or query for the fortune reading"),
    )
    result = models.TextField(
        verbose_name=_("Result"),
        blank=True,
        null=True,
        help_text=_("The fortune reading result or interpretation"),
    )
    audio_url = models.CharField(
        verbose_name=_("Audio Path"),
        max_length=300,
        blank=True,
        null=True,
        help_text=_("Relative path to local MP3 file under MEDIA_ROOT"),
    )

    def __str__(self):
        return f"{self.id} - {self.type} - {self.create_time}"


class FortuneSeen(AbstractBaseModel):
    """(2026-12-10, the owner: «some fortunes repeat too much») the ghazals a player has already been
    given in this round: the next fortune is one they have not seen, until all of them have been."""

    customer = models.ForeignKey("users.Customer", on_delete=models.CASCADE, related_name="fortunes_seen", verbose_name=_("کاربر"))
    reading = models.ForeignKey(FortuneReading, on_delete=models.CASCADE, related_name="seen_by", verbose_name=_("فال"))

    class Meta(AbstractBaseModel.Meta):
        verbose_name = _("فال دیده‌شده")
        verbose_name_plural = _("فال‌های دیده‌شده")
        constraints = [models.UniqueConstraint(fields=["customer", "reading"], name="fortune_seen_once")]
