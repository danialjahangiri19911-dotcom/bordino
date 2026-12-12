"""The four starting points of a new game. Each is a complete, valid definition (tests check it) the
creator then edits: names, places and answers in brackets are theirs to fill in."""

import re
from copy import deepcopy

from apps.gamemaster import first_meeting

TEMPLATES = {
    # (2026-12-05) a ready birthday game: three envelopes, then a birthday note. Built from a few choices
    # (first_meeting.py); playable as a sample before anything is created («نمونه رو بازی کن»).
    first_meeting.KEY: {
        "category": "personal",
        "name": first_meeting.TITLE,
        "summary": first_meeting.SUMMARY,
        "icon": "heart",
        "sample": True,
        "definition": first_meeting.sample(),
    },
    "birthday": {
        "category": "personal",
        "name": "تولد معمایی",
        "summary": "چند سرنخ کوچک که آخرش به هدیهٔ تولد می‌رسد.",
        "icon": "gift",
        # (2026-12-12) a sample to play in the picker: the blanks filled with an example
        "sample": True,
        "sample_answers": {"s1": ["کافه نارنج"]},
        "sample_stages": {
            "s3": {"text": "یه سال دیگه کنارت گذشت و هنوزم هر روزش برام قشنگ بود. ممنونم که هستی."},
            "s4": {"text": "هدیه‌ت اینجاست: توی کمد، طبقهٔ دوم 🎁"},
        },
        "definition": {
            "title": "یک معما برای تولدت",
            "summary": "سرنخ‌ها را دنبال کن تا به هدیه‌ات برسی.",
            "story": "امروز روز توست! چند سرنخ برایت گذاشته‌ام؛ هر کدام را که حل کنی، بعدی باز می‌شود.",
            "access": "private",
            "finish_points": 0,
            "budget_points": 0,
            "completion_message": "تولدت مبارک! هدیه‌ات همان‌جاست که آخرین سرنخ گفت.",
            "stages": [
                {"id": "s1", "type": "question", "title": "خاطرهٔ اول", "text": "اولین بار کجا همدیگر را دیدیم؟",
                 "question": "اسم آن جا چه بود؟", "answers": ["(جواب را اینجا بنویسید)"], "hints": ["یک کافه بود…"], "points": 0},
                {"id": "s2", "type": "choice", "title": "یک انتخاب", "text": "کدام را بیشتر از همه دوست داری؟",
                 "question": "کدام؟", "options": ["کتاب", "گل", "شکلات"], "answers": ["گل"], "points": 0},
                {"id": "s3", "type": "media", "title": "یک پیام", "text": "این را از ته دل نوشتم… (پیام خودتان را بنویسید)", "points": 0},
                {"id": "s4", "type": "reward", "title": "هدیه", "text": "هدیه‌ات در (جای هدیه) منتظر توست.", "coupon": "", "points": 0},
            ],
        },
    },
    # (2026-12-05) two friends, a café's chocolate cake and a suspicious receipt; the last card is a real
    # invitation. Only existing stage types: a choice (the receipt), read-only cards with their own button
    # words ("continue"), a choice whose two answers both go on (the banter). Personal, so private.
    "second_witness": {
        "category": "personal",
        "name": "شاهد دوم لازم است",
        "summary": "یه قهوه، یه برش کیک، دو تا چنگال. این رسید یه جای کارش می‌لنگه. می‌فهمی کجاش؟",
        "icon": "coffee",
        "sample": True,
        "definition": {
            "title": "شاهد دوم لازم است",
            "summary": "یه قهوه، یه برش کیک، دو تا چنگال. این رسید یه جای کارش می‌لنگه. می‌فهمی کجاش؟",
            "story": "یه پرونده دارم که تنهایی نمی‌تونم ببندمش. سه دقیقه وقت داری، کارآگاه؟",
            "access": "private",
            "finish_points": 0,
            "budget_points": 0,
            "hint_penalty": 0,
            "completion_message": "جوابت ثبت شد؛ سازندهٔ همین بازی می‌بینه‌ش. 😄",
            "stages": [
                {"id": "s1", "type": "choice", "title": "رسید مشکوک",
                 "text": "رسید کافه:\n• یه قهوه\n• یه برش کیک شکلاتی\n• دو تا چنگال",
                 "question": "من تنها رفتم کافه. کدوم خط این رسید لو می‌ده که کل داستان رو نگفتم؟",
                 "options": ["یه قهوه", "یه برش کیک شکلاتی", "دو تا چنگال"], "answers": ["دو تا چنگال"],
                 "continue": "", "points": 0},
                {"id": "s2", "type": "media", "title": "واسه صندلی روبه‌رو",
                 "text": "آره، دومی رو خودم خواستم. حالا ببین واسه کی.\n\nکنار پنجره یه میز دونفره‌ست. روی میز یه کاغذ تاخورده گذاشتم. روش نوشتم: «واسه صندلی روبه‌رو».",
                 "continue": "بازش کن، فضول 😄", "points": 0},
                # the inside joke: the stage to edit for your own
                {"id": "s3", "type": "media", "title": "کاغذ تاخورده",
                 "text": "دنبال کسی‌ام که اول می‌گه «من دسر نمی‌خوام»، بعد با چنگالش صاف می‌ره سراغ کیک من. کسی رو نمی‌شناسی؟",
                 "continue": "خیلی خب، گرفتم منظورت کیه 😂", "points": 0},
                {"id": "s4", "type": "choice", "title": "کل‌کل کیک", "text": "",
                 "question": "من می‌گم این بهترین کیک شکلاتی شهره. حرفمو همین‌جوری قبول می‌کنی؟",
                 "options": ["تو؟ دفعهٔ پیشم همینو گفتی 😂", "تا خودم نخورم، قبول نیست."],
                 "answers": ["تو؟ دفعهٔ پیشم همینو گفتی 😂", "تا خودم نخورم، قبول نیست."], "points": 0},
                # the invitation: the place and time to edit for your own (the café and the time are only a sample)
                {"id": "s5", "type": "media", "title": "چنگال دوم",
                 "text": "از اولم می‌دونستم بدون مدرک قانع نمی‌شی.\nخب کارآگاه، چنگال دوم مال تو بود.\n\nپنجشنبه ساعت ۶، کافه‌ی نارنج؟ این بار دوتایی بریم. من کیک سفارش می‌دم، تو هم طبق معمول «فقط یه قاشق» بخور 😄",
                 "continue": "جواب بدم", "points": 0},
                # the reply to the invitation: an explicit choice, kept for the creator (all three go on)
                {"id": "s6", "type": "choice", "title": "جواب تو", "text": "",
                 "question": "چی می‌گی؟",
                 "options": ["پایه‌ام", "یه روز دیگه بریم؟", "فعلاً بی‌خیال کیک"],
                 "answers": ["پایه‌ام", "یه روز دیگه بریم؟", "فعلاً بی‌خیال کیک"], "reply": True, "points": 0},
            ],
        },
    },
    # (2026-12-06, the owner) a short love note game: one memory to answer, then the message. Made from
    # the owner's own game of that name (its answer is not copied: the creator writes theirs).
    "maybe_you_dont_know": {
        "category": "personal",
        "name": "شاید ندونی چقدر دوستت دارم",
        "summary": "یه سؤال از اولین دیدارتون؛ اگه درست جواب بده، پیامت رو می‌خونه.",
        "icon": "heart",
        # the sample is the owner's game as it was played (its answer shown in the sample)
        "sample": True,
        "sample_answers": {"s1": ["مهستان"]},
        # (its stage is titled «۱»; the sample shows «مرحلهٔ ۱ از ۱» already)
        "sample_stages": {"s1": {"title": ""}},
        "sample_completion": "پیدا کردی! همون‌جایی که اولین بار دیدمت؛ هنوزم عزیزترین جای دنیاست برام.",
        "definition": {
            "title": "شاید ندونی چقدر دوستت دارم",
            "summary": "چیزی ندونی بهتره",
            "story": "سلام، الان از هم دوریم میدونم ولی میخوام بهم کمک کنی یچیزی که گم کردمو پیدا کنم",
            "access": "private",
            "finish_points": 0,
            "budget_points": 0,
            "completion_message": "(اینجا بنویس آخر بازی چی ببینه؛ مثلاً همون چیزی که می‌خوای بدونه.)",
            "stages": [
                {"id": "s1", "type": "question", "title": "۱", "text": "",
                 "question": "اولین جایی که همو دیدیم کجا بود", "answers": ["(جواب را اینجا بنویسید)"], "points": 0},
            ],
        },
    },
    "store_qr": {
        "category": "business",
        "name": "چالش QR فروشگاه",
        "summary": "بازیکن معما را حل می‌کند، به فروشگاه می‌آید و QR را اسکن می‌کند.",
        "icon": "qr-code",
        "definition": {
            "title": "راز فروشگاه ما",
            "summary": "یک معمای کوتاه و یک هدیه در فروشگاه.",
            "story": "در این محله یک فروشگاه هست که رازی دارد. سرنخ را حل کن و خودت را برسان.",
            "access": "public",
            "finish_points": 1000,
            "budget_points": 300000,
            "capacity": 100,
            "completion_message": "خوش آمدی! کد تخفیفت را به صندوق نشان بده.",
            "stages": [
                {"id": "s1", "type": "question", "title": "سرنخ", "text": "جایی که (توصیف فروشگاه بدون نام)…",
                 "question": "اسم فروشگاه چیست؟", "answers": ["(نام فروشگاه)"], "hints": ["نزدیک (یک نشانی معروف)"], "points": 1000},
                {"id": "s2", "type": "qr", "title": "رسیدی؟", "text": "QR کنار صندوق را اسکن کن.",
                 "place": {"name": "(نام فروشگاه)", "address": "(نشانی)", "about": "", "offer": "۱۰٪ تخفیف با نشان دادن همین صفحه"},
                 "points": 1000, "coupon": "(کد تخفیف)"},
            ],
        },
    },
    "city_hunt": {
        "category": "pro",
        "name": "گنج‌یابی شهری",
        "summary": "چند جای دیدنی شهر؛ هر کدام با موقعیت گوشی یا QR تأیید می‌شود.",
        "icon": "map-pin",
        "definition": {
            "title": "گنج‌یابی در (محله)",
            "summary": "سه جای دیدنی، سه سرنخ.",
            "story": "نقشهٔ قدیمی پیدا شده؛ سه جا رویش علامت خورده. پیدایشان کن.",
            "area": "(محله یا خیابان)",
            "duration_minutes": 90,
            "access": "public",
            "finish_points": 3000,
            "budget_points": 900000,
            "capacity": 100,
            "completion_message": "گنج را پیدا کردی! شهر را بهتر می‌شناسی.",
            "stages": [
                {"id": "s1", "type": "location", "title": "جای اول", "text": "(سرنخ بدون نام محل)",
                 "lat": 35.6997, "lng": 51.338, "radius_m": 120, "place": {"name": "(نام محل)", "address": "", "about": ""},
                 "hints": ["(اشارهٔ کوچک)", "(اشارهٔ بزرگ‌تر)"], "points": 2000},
                {"id": "s2", "type": "question", "title": "جای دوم", "text": "(سرنخ)", "question": "(پرسشی که جوابش در محل است)",
                 "answers": ["(جواب)"], "check_location": True, "lat": 35.7, "lng": 51.34, "radius_m": 120,
                 "place": {"name": "(نام محل)", "address": "", "about": ""}, "points": 2000},
                {"id": "s3", "type": "qr", "title": "جای سوم", "text": "(سرنخ)", "place": {"name": "(نام محل)", "address": "", "about": ""}, "points": 2000},
            ],
        },
    },
    "quiz": {
        "category": "pro",
        "name": "مسابقهٔ چندمرحله‌ای",
        "summary": "چند پرسش پشت سر هم؛ هر جواب درست سکه دارد.",
        "icon": "list",
        "definition": {
            "title": "مسابقهٔ (موضوع)",
            "summary": "پنج پرسش، یک برنده: تو!",
            "story": "آماده‌ای؟ هر جواب درست پرسش بعدی را باز می‌کند.",
            "access": "public",
            "finish_points": 1000,
            "hint_penalty": 50,
            "budget_points": 400000,
            "capacity": 100,
            "completion_message": "آفرین! همهٔ پرسش‌ها را جواب دادی.",
            "stages": [
                {"id": "s1", "type": "choice", "title": "پرسش ۱", "text": "", "question": "(پرسش)", "options": ["الف", "ب", "ج"], "answers": ["الف"], "points": 500},
                {"id": "s2", "type": "choice", "title": "پرسش ۲", "text": "", "question": "(پرسش)", "options": ["الف", "ب", "ج"], "answers": ["ب"], "points": 500},
                {"id": "s3", "type": "question", "title": "پرسش ۳", "text": "", "question": "(پرسش با جواب عددی)", "answers": ["1404"], "answer_type": "number", "points": 1000},
                {"id": "s4", "type": "puzzle", "title": "معما", "text": "(معما)", "question": "جواب معما؟", "answers": ["(جواب)"], "hints": ["(اشاره)"], "points": 1000, "time_limit_s": 120},
            ],
        },
    },
}


def listing() -> list[dict]:
    return [
        {"id": key, "category": t["category"], "name": t["name"], "summary": t["summary"], "icon": t["icon"], "stages": len(t["definition"]["stages"]),
         # «نمونه رو بازی کن» (played as it is, nothing created) and a focused editor of its own
         "sample": bool(t.get("sample")), "editor": key if key == first_meeting.KEY else "",
         # «برای کیه؟» (2026-12-12): the questions that write this template for one person (quick.py)
         "form": _forms().get(key)}
        for key, t in TEMPLATES.items()
    ]


def _forms() -> dict:
    from apps.gamemaster import quick  # pylint: disable=import-outside-toplevel

    return quick.forms()


def definition(key: str) -> dict | None:
    template = TEMPLATES.get(key)
    if key == first_meeting.KEY:
        return first_meeting.sample()  # (always the defaults: never anyone's own notes)
    return deepcopy(template["definition"]) if template else None


def sample(key: str) -> dict | None:
    """A template's sample to play as it is (only the templates that offer one)."""
    template = TEMPLATES.get(key)
    if not (template and template.get("sample")):
        return None
    d = definition(key)
    # (a sample may play with its own answers and ending: the creator's copy keeps the blanks to fill)
    for stage in d["stages"]:
        if stage["id"] in template.get("sample_answers", {}):
            stage["answers"] = list(template["sample_answers"][stage["id"]])
    for stage in d["stages"]:
        stage.update(deepcopy(template.get("sample_stages", {}).get(stage["id"], {})))
    if template.get("sample_completion"):
        d["completion_message"] = template["sample_completion"]
    return d


# ── a template's blanks (2026-12-11) ──
# A template marks what the creator fills in with brackets: «(جواب را اینجا بنویسید)», «(جای هدیه)». A
# game that still has one of them would ask its player for the bracket itself: it is not finished.

_BLANK = re.compile(r"\([^()\n]{2,80}\)")


def _strings(value):
    if isinstance(value, str):
        yield value
    elif isinstance(value, dict):
        for v in value.values():
            yield from _strings(v)
    elif isinstance(value, list):
        for v in value:
            yield from _strings(v)


def _blanks() -> frozenset:
    found = set()
    for key, t in TEMPLATES.items():
        if key == first_meeting.KEY:
            continue
        for text in _strings(t["definition"]):
            found.update(_BLANK.findall(text))
    return frozenset(found)


BLANKS = _blanks()


def unfilled(text: str) -> str:
    """The first template blank left in `text` («(نشانی)»), or ""."""
    if not text or "(" not in text:
        return ""
    return next((b for b in _BLANK.findall(text) if b in BLANKS), "")


def blank_problems(definition: dict) -> dict:
    """{path: message} for every field still holding a template's blank."""
    out = {}

    def note(path, text):
        b = unfilled(text)
        if b and path not in out:
            out[path] = f"این جای خالیِ قالب هنوز پر نشده: «{b}»"

    for field in ("title", "summary", "story", "completion_message"):
        note(field, definition.get(field) or "")
    for i, s in enumerate(definition.get("stages") or []):
        p = f"stages.{i}"
        for field in ("title", "text", "question", "coupon"):
            note(f"{p}.{field}", s.get(field) or "")
        for x in s.get("answers") or []:
            note(f"{p}.answers", x)
        for x in s.get("options") or []:
            note(f"{p}.options", x)
        for x in s.get("hints") or []:
            note(f"{p}.hints", x)
        for field in ("name", "address", "about", "offer"):
            note(f"{p}.place.{field}", (s.get("place") or {}).get(field) or "")
    return out
