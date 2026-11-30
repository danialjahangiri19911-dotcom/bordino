"""Pricing of 2026-11-30, in the existing configuration (no new price tables):

- 2048, Sudoku (every level), Dowr and Pantomime: free to start (play_cost 0). Rounds already paid for
  keep their terms (a Sudoku round remembers its charge; saved games are untouched).
- New prices, admin-editable like any other: a paid 2048 undo («game_2048_undo» = 20) and the host
  sessions («dowr_host» = 3,000, «pantomime_host» = 2,000). An existing row is left as it is.
- The rewarded-video payout (AD_REWARD_POINTS) to 20 coins; ad sessions already started keep theirs.
Spy, Crash, Chicken, the wheel, lotteries, missions and coin packages are not touched.
Reversing this migration leaves prices as they are (money settings are not changed back silently).
"""
from django.db import migrations

FREE = ("game_2048", "sudoku", "dowr", "pantomime")
NEW_PRICES = {"game_2048_undo": 20, "dowr_host": 3000, "pantomime_host": 2000}
AD_POINTS = "20"


def forwards(apps, schema_editor):
    GameConfiguration = apps.get_model("configuration", "GameConfiguration")
    SystemConfiguration = apps.get_model("configuration", "SystemConfiguration")
    GameConfiguration.objects.filter(game_name__in=FREE).update(play_cost=0)
    for name, cost in NEW_PRICES.items():
        if not GameConfiguration.objects.filter(game_name=name, difficulty_level__isnull=True).exists():
            GameConfiguration.objects.create(game_name=name, difficulty_level=None, play_cost=cost, is_active=True)
    row = SystemConfiguration.objects.filter(key="AD_REWARD_POINTS").first()
    if row:
        # The old payout, whether set as the value or only as the default, becomes 20.
        if row.value in (None, "", "500"):
            row.value = None
        row.default_value = AD_POINTS
        row.save(update_fields=["value", "default_value"])
    # The settings are cached (generation per key): move AD_REWARD_POINTS on so the new value is read at once.
    try:
        from django.core.cache import cache  # pylint: disable=import-outside-toplevel

        key = "system_config_gen:AD_REWARD_POINTS"
        cache.set(key, int(cache.get(key) or 0) + 1, None)
    except Exception:  # pylint: disable=broad-except
        pass


class Migration(migrations.Migration):
    # (after the migrations that create and price these rows: the coin economy's and the ad settings')
    dependencies = [
        ("configuration", "0006_gameconfiguration_play_cost"),
        ("coins", "0003_coin_economy"),
        ("wallet", "0037_host_session"),
    ]

    operations = [migrations.RunPython(forwards, migrations.RunPython.noop)]
