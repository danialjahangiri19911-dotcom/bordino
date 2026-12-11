"""A stage passed without solving it, after a hint (2026-12-11): additive, false for every visit so far."""

from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ("missions", "0009_reveal_steps"),
    ]

    operations = [
        migrations.AddField(
            model_name="mysterycheckin",
            name="skipped",
            field=models.BooleanField(default=False, verbose_name="رد شده"),
        ),
    ]
