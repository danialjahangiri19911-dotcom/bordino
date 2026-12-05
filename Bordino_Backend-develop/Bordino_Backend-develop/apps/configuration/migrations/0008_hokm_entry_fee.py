"""«حکم» costs 20 coins a match (the owner, 2026-12-05), like the other games with an entry fee: one
GameConfiguration row (no level), edited afterwards in «بردینو ادمین» › بسته‌های سکه › هزینهٔ ورود.
An existing row is left as it is (a price set by hand is not overwritten). Reversing leaves the row."""
from django.db import migrations

HOKM_FEE = 20


def forwards(apps, schema_editor):
    GameConfiguration = apps.get_model("configuration", "GameConfiguration")
    if not GameConfiguration.objects.filter(game_name="hokm").exists():
        GameConfiguration.objects.create(game_name="hokm", difficulty_level=None, play_cost=HOKM_FEE, is_active=True)


class Migration(migrations.Migration):
    dependencies = [("configuration", "0007_pricing_2026_11_30")]

    operations = [migrations.RunPython(forwards, migrations.RunPython.noop)]
