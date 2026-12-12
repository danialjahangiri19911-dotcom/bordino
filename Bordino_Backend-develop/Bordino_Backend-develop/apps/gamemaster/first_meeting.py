"""«اولین دیدار، از اون طرف میز» (the owner, 2026-12-05): a ready birthday game. The player opens three
envelopes about the day the two first met — each time they pick first, then see the sender's side —
and then a birthday note. Nothing is right or wrong: the envelopes are «reveal» stages (any option
opens the sender's note; the third opens the invitation the player picked).

The creator makes three easy choices (their first feeling, what stayed with them, which invitations
they can really keep) and may add one private line. Those choices live in the draft under
"first_meeting"; the stages are always built from them here, so a changed choice never leaves a note
that contradicts it. The sample (`build(defaults())`) is playable as it is, before anything is chosen.
"""

from copy import deepcopy

KEY = "first_meeting"
TITLE = "اولین دیدار، از اون طرف میز"
SUMMARY = "سه پاکت از اولین دیدارتون و یک سورپرایز تولد. تو حدس می‌زنی و بعد می‌بینی اون روز از نگاه من چطور بوده."
STORY = "برای تولدت سه تا پاکت کنار گذاشتم. توی هر کدوم یه تکه از اولین باریه که همدیگه رو دیدیم. اول تو انتخاب کن، بعد ببین توی پاکت من چیه."
START = "بریم سراغ پاکت اول"

# Envelope 1 — the player's own feeling (never judged); the last one asks the sender instead.
PLAYER_FEELINGS = ["یه کم خجالت می‌کشیدم", "کنجکاو بودم بیشتر بشناسمت", "زود احساس راحتی کردم", "یادم نیست، تو بگو!"]
ASK_ME = 3  # (its pick is not echoed back: the player asked the sender to tell)

# The sender's feeling: each with a matching note, so changing the choice never leaves a note that
# says something else.
FEELINGS = {
    "stress": ("یه کم استرس داشتم", "من یه کم استرس داشتم. هی توی دلم تمرین می‌کردم چی بگم و وقتی شروع کردیم به حرف زدن، همه‌ش یادم رفت!"),
    "shy": ("یه کم خجالت می‌کشیدم", "راستش یه کم خجالت می‌کشیدم و سعی می‌کردم نشونش ندم. فکر کنم زیاد هم موفق نبودم!"),
    "curious": ("کنجکاو بودم بیشتر بشناسمت", "همه‌ش کنجکاو بودم. هر جوابی که می‌دادی، یه سؤال تازه توی ذهنم می‌ساخت."),
    "excited": ("ذوق داشتم", "از قبلش ذوق داشتم و تا آخر دیدار هم همون‌جوری موند؛ حتی موقع خداحافظی."),
    "comfort": ("زود احساس راحتی کردم", "عجیب بود؛ انگار خیلی وقته همدیگه رو می‌شناسیم. زود یادم رفت که اولین باره."),
}

# Envelope 2 — what stayed with the sender (the player guesses; any guess opens the sender's own).
MEMORIES = {
    "laugh": ("خنده‌ت", "خنده‌ت. یه جایی بلند خندیدی و همون‌جا فهمیدم این دیدار با بقیه فرق داره."),
    "talk": ("حرف زدنمون", "یه جایی وسط حرفامون یادم رفت دارم سعی می‌کنم تأثیر خوبی بذارم. داشتم خودم می‌شدم."),
    "feeling": ("حسی که کنارت داشتم", "حسی که کنارت داشتم. آروم بودم؛ از اون آرامش‌هایی که آدم دلش می‌خواد دوباره تجربه‌ش کنه."),
}

# Envelope 3 — the invitations the sender can really keep; the player's pick opens its own message.
INVITES = {
    "walk": ("یه دور قدم زدن", "پس قرارمون یه پیاده‌رویه. اگه دوریم، هندزفری‌هامونو می‌ذاریم و هرکدوم از محلهٔ خودمون با هم قدم می‌زنیم."),
    "drink": ("یه نوشیدنی دیگه", "پس این بار نوشیدنی با من. اگه دوریم، هرکدوم لیوان محبوبمون رو میاریم و یه تماس دونفره می‌گیریم."),
    "talk": ("بیشتر حرف زدن", "پس یه وقت دونفره برای خودمون کنار می‌ذاریم. دلم می‌خواد بدونی از اون روز تا حالا چه چیزایی درباره‌ت فهمیدم."),
}
INVITE_PROMPT = "اگه می‌شد آخر اون دیدار یه کم بیشتر با هم بمونیم، کدوم رو انتخاب می‌کردی؟"
ONE_INVITE_PROMPT = "برای تولدت یه قرار کنار گذاشتم. بازش کنیم؟"
ONE_INVITE_ACTION = "قرارمون رو ببین"

BIRTHDAY_TITLE = "یه چیز دیگه مونده…"
BIRTHDAY_NOTE = "شاید دقیق یادمون نباشه اون روز چی گفتیم. من فقط یادمه وقتی تموم شد، دلم می‌خواست دوباره ببینمت. تولدت مبارک ❤️"
SECRET_PROMPT = "بعد از اون دیدار، ته دلت چی گفتی که هیچ‌وقت بهش نگفتی؟"
SECRET_LEAD = "یه چیزی هم هست که اون روز ته دلم گفتم و هیچ‌وقت بهت نگفتم:"

NOTE_MAX = 600
SECRET_MAX = 300


def _text(value, limit: int) -> str:
    return str(value or "").strip()[:limit]


def defaults() -> dict:
    """The sample's choices: the spec's defaults, every invitation on."""
    return {
        "feeling": "stress",
        "feeling_note": FEELINGS["stress"][1],
        "memory": "talk",
        "memory_note": MEMORIES["talk"][1],
        "invites": {key: {"on": True, "text": text} for key, (_label, text) in INVITES.items()},
        "secret": "",
        "birthday_note": BIRTHDAY_NOTE,
    }


def clean_choices(raw) -> dict:
    """The creator's choices, bounded; an empty note falls back to its choice's own prepared note."""
    r = raw if isinstance(raw, dict) else {}
    feeling = r.get("feeling") if r.get("feeling") in FEELINGS else "stress"
    memory = r.get("memory") if r.get("memory") in MEMORIES else "talk"
    invites_raw = r.get("invites") if isinstance(r.get("invites"), dict) else {}
    invites = {}
    for key, (_label, text) in INVITES.items():
        one = invites_raw.get(key) if isinstance(invites_raw.get(key), dict) else {}
        invites[key] = {"on": bool(one.get("on", True)) if one else True, "text": _text(one.get("text"), NOTE_MAX) or text}
    return {
        "feeling": feeling,
        "feeling_note": _text(r.get("feeling_note"), NOTE_MAX) or FEELINGS[feeling][1],
        "memory": memory,
        "memory_note": _text(r.get("memory_note"), NOTE_MAX) or MEMORIES[memory][1],
        "invites": invites,
        "secret": _text(r.get("secret"), SECRET_MAX),
        # (2026-12-12, «برای کیه؟») the recipient's name: the opening says it
        "to": " ".join(_text(r.get("to"), 40).split()),
        "birthday_note": _text(r.get("birthday_note"), NOTE_MAX) or BIRTHDAY_NOTE,
    }


def enabled_invites(choices: dict) -> list[tuple[str, str, str]]:
    """(key, label, message) of each invitation the creator can keep, in the fixed order."""
    return [(key, INVITES[key][0], choices["invites"][key]["text"]) for key in INVITES if choices["invites"][key]["on"]]


def birthday_text(choices: dict) -> str:
    note = choices["birthday_note"]
    if choices["secret"]:
        note += f"\n\n{SECRET_LEAD}\n«{choices['secret']}»"
    return note


def build(choices: dict, title: str = TITLE) -> dict:
    """The whole game from the choices: the opening, three envelopes and the birthday note."""
    c = clean_choices(choices)
    invites = enabled_invites(c)
    one = len(invites) == 1
    return {
        "title": title or TITLE,
        "summary": SUMMARY,
        "story": f"{c['to']} جان، {STORY}" if c["to"] else STORY,
        "access": "private",
        "finish_points": 0,
        "budget_points": 0,
        "hint_penalty": 0,
        "completion_message": "",
        "presentation": {"kind": "envelopes", "start": START, "remix": KEY},
        KEY: c,
        "stages": [
            {
                "id": "s1", "type": "reveal", "title": "حس اول",
                "question": "اولین بار که همدیگه رو دیدیم، بیشتر چه حسی داشتی؟",
                "options": PLAYER_FEELINGS,
                "reveal": {"mode": "same", "head": FEELINGS[c["feeling"]][0], "text": c["feeling_note"], "quiet": [ASK_ME]},
                "continue": "پاکت دوم رو باز کنیم", "points": 0,
            },
            {
                "id": "s2", "type": "reveal", "title": "چیزی که توی ذهنم موند",
                "question": "فکر می‌کنی از اون دیدار بیشتر چی توی ذهن من موند؟",
                "options": [label for label, _note in MEMORIES.values()],
                "reveal": {"mode": "same", "head": MEMORIES[c["memory"]][0], "text": c["memory_note"]},
                "continue": "بریم سراغ پاکت آخر", "points": 0,
            },
            {
                "id": "s3", "type": "reveal", "title": "این بار تو انتخاب کن",
                "question": ONE_INVITE_PROMPT if one else INVITE_PROMPT,
                "options": [ONE_INVITE_ACTION] if one else [label for _key, label, _text in invites],
                # (one invitation: its button «قرارمون رو ببین» is not a pick to echo back)
                "reveal": {"mode": "each", "items": [{"head": label, "text": message} for _key, label, message in invites], "quiet": [0] if one else []},
                "continue": "یادداشت تولدم رو بخونم", "points": 0,
                # (several invitations: the pick is the player's reply to the invitation; a single one is
                # only opened — never reported as an acceptance)
                "reply": not one,
            },
            {
                "id": "s4", "type": "media", "title": BIRTHDAY_TITLE, "text": birthday_text(c),
                "continue": "ممنونم ❤️", "points": 0,
            },
        ],
    }


def sample() -> dict:
    """The public sample, exactly as a new copy starts (no creator's notes in it)."""
    return deepcopy(build(defaults()))


def problems(definition: dict) -> dict:
    """What this template needs beyond the usual checks: at least one invitation."""
    c = definition.get(KEY)
    if isinstance(c, dict) and not enabled_invites(clean_choices(c)):
        return {f"{KEY}.invites": "دست‌کم یک قرار رو روشن کن تا پاکت سوم خالی نمونه."}
    return {}


def rebuild(definition: dict) -> dict:
    """A draft of this template saved: its stages rebuilt from its choices (its title kept)."""
    if not isinstance(definition, dict) or not isinstance(definition.get(KEY), dict):
        return definition
    built = build(definition[KEY], title=_text(definition.get("title"), 120))
    # What the generic settings keep (dates, availability, presenter, cover) stays the creator's.
    for key in ("presenter", "cover", "availability", "starts_at", "ends_at", "audience", "leaderboard"):
        if key in definition:
            built[key] = definition[key]
    return built


def catalog() -> dict:
    """What the focused editor offers (the creator's three choices and their prepared notes)."""
    return {
        "feelings": [{"key": k, "label": label, "note": note} for k, (label, note) in FEELINGS.items()],
        "memories": [{"key": k, "label": label, "note": note} for k, (label, note) in MEMORIES.items()],
        "invites": [{"key": k, "label": label, "text": text} for k, (label, text) in INVITES.items()],
        "prompts": {
            "feeling": "اول دیدار چه حسی داشتی؟",
            "memory": "چی بیشتر توی خاطرت موند؟",
            "invites": "چه قراری واقعاً می‌تونی براش بذاری؟",
            "secret": SECRET_PROMPT,
            "one_invite": ONE_INVITE_PROMPT,
            "many_invites": INVITE_PROMPT,
        },
        "defaults": defaults(),
    }
