from celery import shared_task

from apps.gamemaster import services


@shared_task
def gamemaster_tick():
    """Creator games kept in step with time: expired, wrapped up (budget back, leaderboard frozen),
    «ending soon» notices. The game runtime refuses late moves on its own; this only records."""
    return services.tick()


@shared_task(soft_time_limit=150, time_limit=180)
def gamemaster_ai_write(game_id: str):
    """«متن‌ها رو هوش مصنوعی بنویسه»: one game's texts from the dev-box writer (ai_writer.py)."""
    from apps.gamemaster import ai_writer  # pylint: disable=import-outside-toplevel

    return ai_writer.run(game_id)


@shared_task
def gamemaster_auto_review():
    """Every minute: creator games waiting for review whose automatic confirmation is due
    (GM_REVIEW_MODE «auto» after GM_AUTO_APPROVE_MINUTES, or «skip»)."""
    return services.auto_approve_due()


@shared_task(soft_time_limit=150, time_limit=180)
def gamemaster_card_ai_write(card_id: str):
    """A card's texts from the same writer (cards.run_ai)."""
    from apps.gamemaster import cards  # pylint: disable=import-outside-toplevel

    return cards.run_ai(card_id)
