# 2026-12-14: a card's link opens for 3 months (expires_at), the maker can turn it off («paused»),
# and «delete» now deletes. Every existing card gets 3 months from the day it was made.

from datetime import timedelta

from django.db import migrations, models


def backfill(apps, schema_editor):
    Card = apps.get_model("gamemaster", "Card")
    for card in Card.objects.filter(expires_at__isnull=True).only("pk", "create_time"):
        Card.objects.filter(pk=card.pk).update(expires_at=card.create_time + timedelta(days=90))


class Migration(migrations.Migration):
    dependencies = [
        ("gamemaster", "0010_card_music"),
    ]

    operations = [
        migrations.AddField(
            model_name="card",
            name="expires_at",
            field=models.DateTimeField(blank=True, db_index=True, null=True),
        ),
        migrations.AlterField(
            model_name="card",
            name="status",
            field=models.CharField(
                choices=[("active", "فعال"), ("paused", "لینک خاموش"), ("archived", "بسته‌شده")], db_index=True, default="active", max_length=10
            ),
        ),
        migrations.RunPython(backfill, migrations.RunPython.noop),
    ]
