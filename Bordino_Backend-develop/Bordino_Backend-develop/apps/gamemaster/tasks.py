from celery import shared_task

from apps.gamemaster import services


@shared_task
def gamemaster_tick():
    """Creator games kept in step with time: expired, wrapped up (budget back, leaderboard frozen),
    «ending soon» notices. The game runtime refuses late moves on its own; this only records."""
    return services.tick()


@shared_task
def gamemaster_auto_review():
    """Every minute: creator games waiting for review whose automatic confirmation is due
    (GM_REVIEW_MODE «auto» after GM_AUTO_APPROVE_MINUTES, or «skip»)."""
    return services.auto_approve_due()
