# 2026-12-14: a card's music (a song kept whole + the cut piece that plays) and when each sound plays.
# Additive only: every existing card keeps playing exactly as before (no music, voice at the end).

import django.db.models.deletion
from django.db import migrations, models

import apps.gamemaster.models


class Migration(migrations.Migration):
    dependencies = [
        ("gamemaster", "0009_cards"),
    ]

    operations = [
        migrations.AddField(
            model_name="cardvoice",
            name="role",
            field=models.CharField(choices=[("voice", "صدا"), ("music", "موسیقی")], default="voice", max_length=10),
        ),
        migrations.AddField(
            model_name="card",
            name="music",
            field=models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name="music_cards", to="gamemaster.cardvoice"),
        ),
        migrations.AddField(
            model_name="card",
            name="music_clip",
            field=models.FileField(blank=True, default="", upload_to=apps.gamemaster.models.card_clip_upload),
        ),
        migrations.AddField(
            model_name="card",
            name="sound",
            field=models.JSONField(blank=True, default=dict),
        ),
    ]
