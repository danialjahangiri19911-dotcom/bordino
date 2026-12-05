"""Automatic confirmation of creator games (the owner, 2026-12-05): a submitted version is confirmed by
itself after GM_AUTO_APPROVE_MINUTES (1 by default), or at once when the review is skipped
(GM_REVIEW_MODE). Such a confirmation has no reviewer, so a review row may now have none; and a
one-minute timer (celery beat) confirms what is due."""

from django.conf import settings
from django.db import migrations, models
import django.db.models.deletion


def forwards(apps, schema_editor):
    CrontabSchedule = apps.get_model("django_celery_beat", "CrontabSchedule")
    PeriodicTask = apps.get_model("django_celery_beat", "PeriodicTask")
    if PeriodicTask.objects.filter(name="gamemaster_auto_review").exists():
        return
    cron = CrontabSchedule.objects.create(
        minute="*", hour="*", day_of_week="*", day_of_month="*", month_of_year="*",
        timezone=getattr(settings, "TIME_ZONE_CELERY_BEAT", settings.TIME_ZONE),
    )
    PeriodicTask.objects.create(name="gamemaster_auto_review", task="apps.gamemaster.tasks.gamemaster_auto_review", crontab=cron, enabled=True, args="[]")


def backwards(apps, schema_editor):
    apps.get_model("django_celery_beat", "PeriodicTask").objects.filter(name="gamemaster_auto_review").delete()


class Migration(migrations.Migration):
    dependencies = [
        ("gamemaster", "0005_series_and_timer"),
        ("django_celery_beat", "0019_alter_periodictasks_options"),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        migrations.AlterField(
            model_name="gamereview",
            name="reviewer",
            field=models.ForeignKey(null=True, blank=True, on_delete=django.db.models.deletion.PROTECT, related_name="+", to=settings.AUTH_USER_MODEL),
        ),
        migrations.RunPython(forwards, backwards),
    ]
