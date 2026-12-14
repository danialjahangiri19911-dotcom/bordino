"""«کارت پستال» (2026-12-12): a greeting card at a link, made in four steps like joygram.io's cards.

1. The occasion («برای چه مناسبتی؟») and a template that fits it (each has its own opening to tap).
2. Who it is for: a name, the maker's name, the relation, a tone, and optionally their own words.
3. Up to six photos (the creator's GameAsset uploads, the same upload as a game's photos).
4. A voice note (recorded in the browser or picked; required only by «نوار صدا»).

The card is written at once from the wording below (or by the AI writer, ai_writer's relay, when the
creator asks for it and it is there), shown full screen to its maker, and opened by anyone with its link —
no sign-in, nothing reviewed: it is private to that link, like a message, and holds no links.
"""

import hashlib
import json
import re
import secrets as _secrets

from django.core.cache import cache
from django.db import transaction
from datetime import timedelta

from django.db.models import F, Q
from django.utils import timezone

from apps.gamemaster import ai_writer, audio, services
from apps.gamemaster.models import Card, CardVoice, GameAsset

NAME_MAX = 40
# (2026-12-14: every text the maker writes may be twice as long as at first; names stay short)
MESSAGE_MAX = 1000
MENTION_MAX = 400
TITLE_MAX = 140
SIGN_MAX = 120
VOICE_LABEL_MAX = 80
CAPTION_MAX = 80
MAX_PHOTOS = 6  # a classic card's photos (a card type may allow more, up to PHOTOS_CEILING)
PHOTOS_CEILING = 12
DATE_MAX = 48  # «پاییز ۱۴۰۲», «اولین سفرمون» … free words, not a calendar date
VOICE_MAX_BYTES = 3 * 1024 * 1024
VOICE_MAX_SECONDS = 60
LOOKS = ("neu", "brutal", "neon")

# (2026-12-14: no limit on how many cards a person makes or keeps open, at the owner's wish; uploads keep theirs)
VOICES_PER_DAY = 40
VOICES_TOTAL = 400
MUSIC_MAX_BYTES = 15 * 1024 * 1024  # a whole song from a phone; only the cut piece ever reaches a receiver
MUSIC_MAX_SECONDS = 600
CLIP_MIN = 5
CLIP_MAX = 120
SOUND_AT = ("steps", "end")  # during the opening and the steps / at the end

PURPOSES = [
    {"id": "birthday", "label": "تولد", "emoji": "🎂"},
    {"id": "love", "label": "عاشقانه", "emoji": "💕"},
    {"id": "anniversary", "label": "سالگرد", "emoji": "💍"},
    {"id": "miss", "label": "دلتنگی", "emoji": "✈️"},
    {"id": "thanks", "label": "تشکر", "emoji": "🙏"},
    {"id": "congrats", "label": "تبریک و موفقیت", "emoji": "🎓"},
    {"id": "yalda", "label": "شب یلدا", "emoji": "🍉"},
    {"id": "parents", "label": "مامان و بابا", "emoji": "💐"},
    {"id": "friend", "label": "رفاقت", "emoji": "🫶"},
    {"id": "sorry", "label": "آشتی", "emoji": "🕊️"},
]
PURPOSE_IDS = [p["id"] for p in PURPOSES]
_ALL = PURPOSE_IDS

# Each template is its own opening (drawn by the front, bd/gm/cards/openings); the scenes after it are shared.
# A template with a "kind" (2026-12-13, the kinds of joygram.io's other card types) is a whole experience of
# its own instead (bd/gm/cards/kinds), with its own photo rules: photos_min / photos_max, how long a photo's
# words may be (note_max: a caption, or the note «on the back») and whether each photo has a «when» (dates).
KINDS = [
    {
        "id": "voicenote",
        "kind": "voicenote",
        "name": "یادداشت صوتی",
        "emoji": "🎙️",
        "about": "عکس‌هاتون مثل پولاروید روی دیوار، و یه پاکت که برچسبش رو می‌کَنه و صدات پخش می‌شه. سریع‌ترین کارت؛ نیم‌دقیقه‌ای آماده‌ست.",
        "purposes": _ALL,
        "voice": "required",
        "photos_min": 0,
        "photos_max": 6,
        "note_max": CAPTION_MAX,
    },
    {
        "id": "wheel",
        "kind": "wheel",
        "name": "چرخ‌وفلک عشق",
        "emoji": "🎡",
        "about": "یه چرخ‌وفلک از عکس‌هاتون. چرخ رو با انگشت می‌چرخونه و هر کابین رو باز کنه، پشت عکس یه جمله از تو نوشته؛ یکی از کابین‌ها هم صدای خودته.",
        "purposes": ["love", "anniversary", "birthday", "miss", "friend", "parents"],
        "voice": "optional",
        "photos_min": 4,
        "photos_max": 6,
        "note_max": 240,
    },
    {
        "id": "story",
        "kind": "story",
        "name": "داستان ما",
        "emoji": "🎞️",
        "about": "یه فیلم قدیمی از داستان‌تون: کلاکت می‌زنه، شمارش ۳، ۲، ۱ و بعد عکس‌ها روی نوار فیلم با زمان و توضیحش رد می‌شن. آخرش هم «پایان».",
        "purposes": ["love", "anniversary", "friend", "miss", "parents", "birthday"],
        "voice": "optional",
        "photos_min": 3,
        "photos_max": 10,
        "note_max": 160,
        "dates": True,
    },
    {
        "id": "scrapbook",
        "kind": "scrapbook",
        "name": "دفترچهٔ خاطرات",
        "emoji": "📖",
        "about": "یه دفترچهٔ فنری از عکس‌هاتون؛ ورقش می‌زنه و زیر هر عکس دست‌خط توئه. اگه صدا بذاری، آخرش یه پاکت صداست.",
        "purposes": ["birthday", "love", "anniversary", "miss", "friend", "parents", "thanks", "congrats"],
        "voice": "optional",
        "photos_min": 5,
        "photos_max": 12,
        "note_max": 120,
    },
]
TEMPLATES = [
    {
        "id": "envelope",
        "name": "پاکت نامه",
        "emoji": "💌",
        "about": "یه پاکت با مهر قرمز. با یه لمس مهرش می‌شکنه، نامه‌ت بیرون میاد و بعد عکس‌ها و صدات.",
        "purposes": _ALL,
        "voice": "optional",
    },
    {
        "id": "gift",
        "name": "جعبهٔ کادو",
        "emoji": "🎁",
        "about": "یه جعبهٔ قرمز با پاپیون زرد. سه بار می‌زنه، جعبه تکون می‌خوره و درش با پاپیون می‌پره هوا.",
        "purposes": ["birthday", "love", "anniversary", "thanks", "congrats", "yalda", "parents", "friend"],
        "voice": "optional",
    },
    {
        "id": "cake",
        "name": "کیک تولد",
        "emoji": "🎂",
        "about": "شمع‌ها رو فوت می‌کنه (با میکروفون گوشی، یا با لمس)؛ آخرین شمع که خاموش شد، آهنگ تولد می‌زنه و کارت باز می‌شه.",
        "purposes": ["birthday"],
        "voice": "optional",
    },
    {
        "id": "cassette",
        "name": "نوار صدا",
        "emoji": "📼",
        "about": "یه نوار کاست با صدای خودت. دکمهٔ پخش رو می‌زنه، صدات پخش می‌شه و عکس‌ها مثل پولاروید میان. سریع‌ترین کارت.",
        "purposes": _ALL,
        "voice": "required",
    },
    {
        "id": "heart",
        "name": "قلب تپنده",
        "emoji": "💗",
        "about": "یه قلب براق که با هر لمس تندتر می‌تپه، تا بترکه و پر از قلب و گلبرگ بشه.",
        "purposes": ["love", "anniversary", "miss", "sorry", "parents", "friend", "thanks"],
        "voice": "optional",
    },
    {
        "id": "scratch",
        "name": "کارت خراشی",
        "emoji": "🪙",
        "about": "روی کارت رو با انگشت می‌خراشه تا پیام اولت پیدا شه.",
        "purposes": _ALL,
        "voice": "optional",
    },
    {
        "id": "yalda",
        "name": "انار یلدا",
        "emoji": "🍉",
        "about": "یه انار درشت؛ با لمس نصف می‌شه و دونه‌هاش می‌ریزه، بعد پیام یلدات.",
        "purposes": ["yalda"],
        "voice": "optional",
    },
    {
        "id": "mistletoe",
        "name": "دارواش",
        "emoji": "🌿",
        "about": "دو تا پنگوئن دور از هم وایسادن. دارواش رو می‌کشه بالای سرشون، به هم نزدیک می‌شن و همدیگه رو می‌بوسن.",
        "purposes": ["love", "anniversary", "yalda", "sorry"],
        "voice": "optional",
    },
    {
        "id": "snowglobe",
        "name": "گوی برفی",
        "emoji": "❄️",
        "about": "یه گوی برفی با اسم شما دو تا روی پایه‌ش. با انگشت برفش رو می‌چرخونه تا گوی روشن شه و باز شه.",
        "purposes": ["love", "anniversary", "yalda", "miss", "friend", "parents"],
        "voice": "optional",
    },
    {
        "id": "snowman",
        "name": "آدم‌برفی",
        "emoji": "⛄",
        "about": "یه گلوله برفی کوچیک. هر بار که می‌زنه یه تیکه از آدم‌برفی ساخته می‌شه، تا آخرش براش دست تکون بده.",
        "purposes": ["yalda", "friend", "love", "miss", "thanks", "parents", "sorry"],
        "voice": "optional",
    },
    {
        "id": "rosecake",
        "name": "کیک گل رز",
        "emoji": "🌹",
        "about": "یه کیک سفید پر از گل رز. با یه لمس کاغذرنگی می‌باره و اولین عکست مثل پولاروید از وسط کیک بیرون میاد.",
        "purposes": ["birthday", "anniversary", "love", "parents"],
        "voice": "optional",
    },
    {
        "id": "camera",
        "name": "عکس فوری",
        "emoji": "📷",
        "about": "یه دوربین عکس فوری. دکمه رو می‌زنه، فلش می‌زنه و اولین عکست آروم‌آروم از دوربین بیرون میاد و ظاهر می‌شه.",
        "purposes": _ALL,
        "voice": "optional",
    },
    {
        "id": "wakeup",
        "name": "بیدارباش پنگوئن",
        "emoji": "🐧",
        "about": "یه پنگوئن زیر پتو خوابه. چند بار می‌زنه تا بیدار شه، از جاش بپره و براش قلب بفرسته.",
        "purposes": ["love", "miss", "friend", "sorry", "birthday"],
        "voice": "optional",
    },
    {
        "id": "penguins",
        "name": "پنگوئن‌های عاشق",
        "emoji": "💐",
        "about": "پرده کنار می‌ره و دو تا پنگوئن با اسم شما، با یه دسته گل، کنار هم وایسادن.",
        "purposes": ["love", "anniversary", "sorry", "miss", "yalda"],
        "voice": "optional",
    },
    {
        "id": "dog",
        "name": "قلقلک هاپو",
        "emoji": "🐶",
        "about": "یه توله‌سگ بامزه. قلقلکش می‌ده تا از خنده ریسه بره و غلت بزنه.",
        "purposes": ["friend", "birthday", "sorry", "thanks", "miss", "love"],
        "voice": "optional",
    },
    {
        "id": "surprise",
        "name": "جعبهٔ شگفتانه",
        "emoji": "📦",
        "about": "یه جعبهٔ مقوایی با برچسب اسمش. با لمس تکون می‌خوره، باز می‌شه و نور ازش بیرون می‌زنه.",
        "purposes": _ALL,
        "voice": "optional",
    },
    {
        "id": "slot",
        "name": "ماشین شانس",
        "emoji": "🎰",
        "about": "دستهٔ ماشین شانس رو می‌کشه، چرخ‌ها می‌چرخن و سه تا قلب کنار هم می‌شینن: جایزهٔ بزرگ!",
        "purposes": ["birthday", "congrats", "friend", "love", "thanks", "anniversary"],
        "voice": "optional",
    },
    {
        "id": "bloom",
        "name": "شکوفه",
        "emoji": "🌸",
        "about": "یه غنچه روی ساقه. با لمس باز می‌شه، گل می‌ده و گلبرگ‌هاش همه‌جا پخش می‌شن.",
        "purposes": ["love", "anniversary", "parents", "thanks", "sorry", "birthday", "congrats", "friend"],
        "voice": "optional",
    },
]
# the order the picker shows them in (an occasion's own first: the cake for a birthday, the pomegranate for Yalda)
ORDER = ["voicenote", "wheel", "story", "scrapbook", "cake", "yalda", "envelope", "gift", "heart", "rosecake", "camera", "bloom", "slot", "surprise", "mistletoe", "penguins", "wakeup", "dog", "snowglobe", "snowman", "scratch", "cassette"]
TEMPLATES = KINDS + TEMPLATES
TEMPLATES.sort(key=lambda t: ORDER.index(t["id"]))
BY_ID = {t["id"]: t for t in TEMPLATES}

RELATIONS = {"love": "عشقم / همسرم", "friend": "دوست", "family": "خانواده", "work": "همکار"}
TONES = {"warm": "احساسی", "fun": "شوخ", "romantic": "عاشقانه"}
ROMANTIC_FOR = {"love"}

# (title, letter, sign-off) per occasion and tone; {to} and {from} are the names. A tone missing here
# falls back to «warm».
WORDS = {
    "birthday": {
        "warm": ("تولدت مبارک {to} 🎂", "امروز روز توئه. یه سال دیگه گذشت و من هنوزم خوشحالم که هستی. امیدوارم امسال پر از روزای خوب باشه؛ پر از خنده، پر از آدمایی که دوستت دارن.", "با کلی دوست داشتن، {from}"),
        "fun": ("تولدت مبارک {to}! 🎉", "یه سال دیگه بزرگ‌تر شدی، ولی نگران نباش، هنوز خوب موندی 😄 امروز هر چی دلت خواست بخور؛ رژیم از فردا. فقط کیکش رو تنهایی نخوری!", "رفیق همیشگیت، {from}"),
        "romantic": ("تولدت مبارک، عشق من", "امروز روزیه که دنیا یه آدم قشنگ‌تر پیدا کرد. هر سال که می‌گذره بیشتر از قبل دوستت دارم. ممنونم که هستی.", "عاشقت، {from}"),
    },
    "love": {
        "warm": ("{to}، تو خیلی برام عزیزی", "فقط خواستم یه جا بنویسم که چقدر حالم با تو خوبه. لازم نیست مناسبتی باشه؛ همین که هستی کافیه.", "{from}"),
        "fun": ("یه اعتراف دارم {to} 😄", "اعتراف می‌کنم از وقتی اومدی، روزام قشنگ‌تر شده. اگه این کارت رو قاب نکنی ناراحت می‌شم!", "با عشق و یه کم خل‌بازی، {from}"),
        "romantic": ("دوستت دارم {to}", "تو قشنگ‌ترین اتفاق زندگیمی. هر روز بیشتر از دیروز دوستت دارم و هنوزم وقتی می‌بینمت قلبم تند می‌زنه.", "تا همیشه مال تو، {from}"),
    },
    "anniversary": {
        "warm": ("سالگردمون مبارک {to}", "یه سال دیگه کنار هم گذشت. ممنونم بابت همهٔ روزای خوب، و حتی روزای سخت که با هم ازشون رد شدیم. منتظر همهٔ سال‌های بعدیم.", "{from}"),
        "fun": ("سالگردمون مبارک! 🎉", "یه سال دیگه منو تحمل کردی؛ واقعاً جایزه داری 😄 قول می‌دم امسالم کلی خاطرهٔ خوب و یه کم دیوونه‌بازی بسازیم.", "همون همیشگیت، {from}"),
        "romantic": ("سالگردمون مبارک، عزیز دلم", "هنوزم یادمه اولین بار که دیدمت. از اون روز تا حالا، هر روزم با تو قشنگ‌تر شده. مرسی که کنارمی.", "عاشقت، {from}"),
    },
    "miss": {
        "warm": ("دلم برات تنگ شده {to}", "فاصله زیاده ولی هر روز به یادتم. این کارت رو فرستادم که بدونی یه نفر این‌جا منتظره دوباره ببینتت.", "به امید دیدار، {from}"),
        "fun": ("دلم برات تنگ شده؛ حتی برای غرغرهات 😄", "کسی نیست که سر انتخاب فیلم باهاش دعوا کنم! زودتر بیا که حوصله‌م سر رفته.", "{from}"),
        "romantic": ("دلم برات یه ذره شده", "جای خالیت همه‌جا پیداست. هر شب به روزی فکر می‌کنم که دوباره دستت رو می‌گیرم.", "منتظرت، {from}"),
    },
    "thanks": {
        "warm": ("ممنونم {to}", "می‌خواستم بدونی کاری که کردی چقدر برام مهم بود. همیشه وقتی لازم بود بودی، و من هیچ‌وقت یادم نمی‌ره.", "با کلی تشکر، {from}"),
        "fun": ("مرسی که هستی {to}! 🙌", "واقعاً بدون تو چی کار می‌کردم؟ احتمالاً هنوز داشتم دنبال راهش می‌گشتم 😄 یه بستنی طلبت!", "{from}"),
        "romantic": ("ممنونم که توی زندگیمی", "برای همهٔ مهربونی‌هات، برای صبرت، برای این‌که همیشه کنارمی. تو بهترین هدیهٔ زندگیمی.", "عاشقت، {from}"),
    },
    "congrats": {
        "warm": ("تبریک می‌گم {to}! 🎓", "خیلی بهت افتخار می‌کنم. می‌دونم چقدر براش زحمت کشیدی و این موفقیت حقت بود. این تازه شروعشه.", "با افتخار، {from}"),
        "fun": ("ایول {to}! ترکوندی 🎉", "دیدی گفتم از پسش برمیای؟ حالا وقت جشنه؛ شیرینیش یادت نره 😄", "طرفدار شمارهٔ یکت، {from}"),
        "romantic": ("بهت افتخار می‌کنم عزیزم", "دیدن خوشحالیت بهترین چیز دنیاست. همیشه می‌دونستم می‌تونی. هر جا بری، من کنارتم.", "{from}"),
    },
    "yalda": {
        "warm": ("یلدات مبارک {to} 🍉", "بلندترین شب سال رسید. امیدوارم امشب کنار آدمای عزیزت باشی، دلت گرم باشه و همهٔ روزای بعدش روشن.", "{from}"),
        "fun": ("یلدات مبارک! سهم انار منو کنار بذار 😄", "امشب یه دقیقه بیشتر وقت داریم برای هندونه خوردن و فال حافظ. یه فال هم برای من بگیر!", "{from}"),
        "romantic": ("یلدا با تو قشنگ‌تره", "بلندترین شب سال هم برای حرف زدن با تو کوتاهه. کاش امشب کنار هم باشیم؛ با انار و چای و کلی حرف.", "عاشقت، {from}"),
    },
    "parents": {
        "warm": ("{to}، دوستت دارم 💐", "برای همهٔ سال‌هایی که بی‌منت کنارم بودی، برای همهٔ دلنگرانی‌ها و مهربونی‌هات ممنونم. هر چی دارم از توئه.", "{from}"),
        "fun": ("{to}، تو بهترینی! 💐", "اعتراف می‌کنم همهٔ اون نصیحت‌ها درست بود 😄 ممنون که با همهٔ شیطنتام کنار اومدی.", "{from}"),
    },
    "friend": {
        "warm": ("{to}، رفیق خوبم", "خوشحالم که توی زندگیمی. با تو روزای سخت راحت‌تر می‌گذره و روزای خوب، بهتر. همیشه هستم.", "رفیقت، {from}"),
        "fun": ("{to}، تو بهترین رفیق دنیایی! 🫶", "یادته چقدر با هم خندیدیم؟ هنوزم بعضی وقتا یادش می‌افتم و تنهایی می‌خندم 😄 زود ببینمت!", "{from}"),
        "romantic": ("{to}، خیلی دوستت دارم", "با تو همه‌چیز قشنگ‌تره. خوشحالم که هم رفیقمی، هم عشقم.", "{from}"),
    },
    "sorry": {
        "warm": ("ببخشید {to}", "می‌دونم ناراحتت کردم و از ته دل متأسفم. برام خیلی مهمی و دلم می‌خواد دوباره مثل قبل باشیم.", "{from}"),
        "fun": ("قهر بسه دیگه؛ آشتی؟ 🕊️", "قبول دارم، تقصیر من بود 😅 بیا آشتی کنیم؛ این دفعه من مهمونت می‌کنم.", "{from}"),
        "romantic": ("ببخشید عزیز دلم", "بدون تو هیچی خوب نیست. ببخش که ناراحتت کردم؛ قول می‌دم بیشتر حواسم باشه.", "دلتنگت، {from}"),
    },
}
VOICE_LABEL = "یه صدا برات گذاشتم 🎧"

# What the writer may write (key, job for the writer, limit); the creator's own letter is never rewritten.
AI_FIELDS = [
    ("title", "The big first line the receiver sees after opening the card: the greeting itself, with the person's name if natural.", 70),
    ("letter", "The card's letter: a short, personal paragraph from the maker to the person (3-4 sentences).", 400),
    ("sign_off", "The sign-off under the letter, ending with the maker's name when there is one.", 60),
]

_URL = re.compile(r"https?://|www\.|\b[\w-]+\.(?:com|ir|net|org|io|me|co|info|xyz|app|link|ly)\b", re.I)
_CONTROL = re.compile(r"[\u0000-\u0008\u000b-\u001f\u007f‎‏‪-‮⁦-⁩]")


class CardError(services.GameMasterError):
    pass


def clean_text(value, limit: int, field: str, *, required: bool = False, multiline: bool = False) -> str:
    """Plain Persian text: no links, no direction tricks, within its limit."""
    text = str(value or "").replace("ي", "ی").replace("ك", "ک")
    text = _CONTROL.sub("", text)
    text = re.sub(r"\r\n?", "\n", text)
    text = re.sub(r"\n{3,}", "\n\n", text) if multiline else re.sub(r"\s+", " ", text)
    text = text.strip()
    if required and not text:
        raise CardError("این را لازم داریم.", "invalid", {field: "این را لازم داریم."})
    if len(text) > limit:
        raise CardError(f"حداکثر {limit} حرف.", "invalid", {field: f"حداکثر {limit} حرف."})
    if _URL.search(text):
        raise CardError("توی کارت نمی‌شه لینک یا آدرس سایت گذاشت.", "invalid", {field: "لینک یا آدرس سایت نمی‌شه گذاشت."})
    return text


def _form_fields() -> list[dict]:
    return [
        {"id": "to", "kind": "text", "label": "اسمش", "required": True, "max": NAME_MAX, "placeholder": "مثلاً سارا", "hint": "روی کارت با همین اسم صداش می‌زنیم."},
        {"id": "from", "kind": "text", "label": "اسم تو", "required": False, "max": NAME_MAX, "placeholder": "مثلاً علی", "hint": "پایین نامه میاد: «از طرف …»."},
        {"id": "relation", "kind": "choice", "label": "چه نسبتی با هم دارید؟", "required": True, "max": 20, "options": [{"value": k, "label": v} for k, v in RELATIONS.items()]},
        {"id": "tone", "kind": "choice", "label": "لحن کارت", "required": False, "max": 20, "default": "warm", "options": [{"value": k, "label": v} for k, v in TONES.items()], "hint": "«عاشقانه» فقط وقتی نسبت «عشقم / همسرم» باشه."},
        {"id": "message", "kind": "note", "label": "پیام خودت", "required": False, "max": MESSAGE_MAX, "placeholder": "اگه بنویسی، همین توی نامه میاد.", "hint": "اختیاری. ننویسی، ما برات می‌نویسیم؛ بعداً هم عوضش می‌کنی."},
        {"id": "mention", "kind": "note", "label": "چیز خاصی هست که بخوای توی متن بیاد؟", "required": False, "max": MENTION_MAX, "placeholder": "مثلاً سفر شمال، عاشق کیک شکلاتیه…", "hint": "اختیاری؛ فقط وقتی هوش مصنوعی می‌نویسه به کار میاد.", "ai_only": True},
    ]


def catalog(user) -> dict:
    ai = ai_writer.available()
    return {
        "purposes": PURPOSES,
        "templates": [dict(t, purposes=list(t["purposes"])) for t in TEMPLATES],
        "form": [f for f in _form_fields() if ai or not f.get("ai_only")],
        "ai": ai,
        "limits": {
            "photos": MAX_PHOTOS,
            "voice_seconds": VOICE_MAX_SECONDS,
            "voice_bytes": VOICE_MAX_BYTES,
            "music_bytes": MUSIC_MAX_BYTES,
            "music_seconds": MUSIC_MAX_SECONDS,
            "clip_min": CLIP_MIN,
            "clip_max": CLIP_MAX,
            "music": audio.available(),
            "texts": {"title": TITLE_MAX, "letter": MESSAGE_MAX, "sign_off": SIGN_MAX, "voice_label": VOICE_LABEL_MAX, "date": DATE_MAX},
        },
    }


def clean_about(raw) -> dict:
    raw = raw if isinstance(raw, dict) else {}
    errors = {}
    out = {}
    for key, limit, required, multi in (("to", NAME_MAX, True, False), ("from", NAME_MAX, False, False), ("message", MESSAGE_MAX, False, True), ("mention", MENTION_MAX, False, True)):
        try:
            out[key] = clean_text(raw.get(key), limit, key, required=required, multiline=multi)
        except CardError as exc:
            errors.update(exc.errors)
    relation = raw.get("relation")
    if relation not in RELATIONS:
        errors["relation"] = "یکی را انتخاب کن."
    out["relation"] = relation if relation in RELATIONS else ""
    tone = raw.get("tone") or "warm"
    if tone not in TONES:
        errors["tone"] = "یکی را انتخاب کن."
    elif tone == "romantic" and relation not in ROMANTIC_FOR:
        tone = "warm"  # («عاشقانه» to a colleague is not what anyone meant)
    out["tone"] = tone if tone in TONES else "warm"
    if errors:
        raise CardError("چند جواب هنوز کامل نیست.", "invalid", {f"about.{k}": v for k, v in errors.items()})
    return out


def _fmt(text: str, about: dict) -> str:
    sender = about.get("from") or ""
    out = text.replace("{to}", about.get("to") or "").replace("{from}", sender)
    if not sender:
        out = re.sub(r"[،,]\s*$", "", out.strip())  # («با کلی دوست داشتن، » with no name)
    return out.strip()


def written(purpose: str, about: dict) -> dict:
    """The pre-written texts for this occasion, tone and person."""
    by_tone = WORDS[purpose]
    title, letter, sign = by_tone.get(about.get("tone") or "warm") or by_tone["warm"]
    return {
        "title": _fmt(title, about)[:TITLE_MAX],
        "letter": about.get("message") or _fmt(letter, about),
        "sign_off": _fmt(sign, about)[:SIGN_MAX],
        "voice_label": VOICE_LABEL,
    }


def photo_rules(template: dict) -> dict:
    """How many photos this template takes, how long each one's words may be, and whether it has a «when»."""
    return {
        "min": int(template.get("photos_min") or 0),
        "max": min(PHOTOS_CEILING, int(template.get("photos_max") or MAX_PHOTOS)),
        "note_max": int(template.get("note_max") or CAPTION_MAX),
        "dates": bool(template.get("dates")),
    }


def _photo_names(p, raw, most: int = MAX_PHOTOS) -> list[str]:
    names = [str(x) for x in (raw if isinstance(raw, list) else [])]
    if len(names) > most or len(set(names)) != len(names):
        raise CardError(f"حداکثر {most} عکس، هر کدوم یه بار.", "invalid", {"photos": "عکس‌ها درست نیستند."})
    if names and set(GameAsset.objects.filter(owner=p, image__in=names).values_list("image", flat=True)) != set(names):
        raise CardError("یکی از عکس‌ها مال این حساب نیست؛ دوباره بارگذاری‌اش کن.", "invalid", {"photos": "عکس نامعتبر"})
    return names


def _photos(p, raw, template: dict | None = None) -> list[dict]:
    """The card's photos from a list of names or {name, caption[, date]}: the maker's own uploads, each
    with the words the maker wrote (none when they wrote none, 2026-12-12: no automatic captions).
    A card type's rules (photo_rules) set how many and how long; «date» only where the type has one."""
    rules = photo_rules(template or {})
    items = raw if isinstance(raw, list) else []
    rows = [x if isinstance(x, dict) else {"name": x} for x in items]
    names = _photo_names(p, [str(x.get("name") or "") for x in rows], rules["max"])
    if len(names) < rules["min"]:
        raise CardError(f"این کارت حداقل {rules['min']} عکس لازم داره.", "invalid", {"photos": f"حداقل {rules['min']} عکس"})
    photos, errors = [], {}
    for i, x in enumerate(rows):
        try:
            item = {"name": str(x.get("name") or ""), "caption": clean_text(x.get("caption"), rules["note_max"], f"photos.{i}", multiline=rules["note_max"] > CAPTION_MAX)}
            if rules["dates"]:
                item["date"] = clean_text(x.get("date"), DATE_MAX, f"photos.{i}.date")
            photos.append(item)
        except CardError as exc:
            errors.update(exc.errors)
    if errors:
        raise CardError("چند متن درست نیست.", "invalid", errors)
    return [ph for ph in photos if ph["name"] in names]


def _voice(p, voice_id, role: str = CardVoice.Role.VOICE) -> CardVoice | None:
    if not voice_id:
        return None
    try:
        return CardVoice.objects.get(pk=voice_id, owner=p, role=role)
    except (CardVoice.DoesNotExist, ValueError, TypeError) as exc:
        raise CardError("این صدا پیدا نشد؛ دوباره ضبطش کن.", "invalid", {"voice": "صدای نامعتبر"}) from exc
    except Exception as exc:  # (a malformed uuid)  pylint: disable=broad-except
        raise CardError("این صدا پیدا نشد؛ دوباره ضبطش کن.", "invalid", {"voice": "صدای نامعتبر"}) from exc


def _sound(card: Card, data: dict, template: dict):
    """The card's music and when each sound plays (data: "music" {id, start, end, fade} | null, "sound"
    {voice_at, music_at}). Voice and music together never play at the same place: one plays during the
    steps, the other at the end. The voice of a card built around it (voice required) stays at the end.
    Cuts the piece that plays when the song or its range changed. Old cards ({} here) are untouched."""
    sound = dict(card.sound or {})
    old_clip = card.music_clip.name if card.music_clip else ""
    if "music" in data:
        raw = data["music"]
        if not raw:
            card.music, card.music_clip = None, ""
            for k in ("start", "end", "fade", "music_at"):
                sound.pop(k, None)
        else:
            raw = raw if isinstance(raw, dict) else {"id": raw}
            song = _voice(card.owner, raw.get("id"), CardVoice.Role.MUSIC)
            try:
                start = round(max(0.0, float(raw.get("start") or 0)), 2)
                end = round(float(raw.get("end") if raw.get("end") is not None else min(song.seconds, start + CLIP_MAX)), 2)
            except (TypeError, ValueError):
                raise CardError("شروع و پایان موسیقی درست نیست.", "invalid", {"music": "بازهٔ نامعتبر"}) from None
            end = min(end, float(song.seconds))
            if end - start < CLIP_MIN - 0.01:
                raise CardError(f"تیکهٔ موسیقی حداقل {CLIP_MIN} ثانیه باشه.", "invalid", {"music": "خیلی کوتاه"})
            if end - start > CLIP_MAX + 0.01:
                raise CardError(f"تیکهٔ موسیقی حداکثر {CLIP_MAX // 60} دقیقه.", "invalid", {"music": "خیلی بلند"})
            fade = raw.get("fade") is not False
            same = card.music_id == song.pk and card.music_clip and (sound.get("start"), sound.get("end"), sound.get("fade")) == (start, end, fade)
            if not same:
                try:
                    clip = audio.cut(song.file, start, end, fade)
                except audio.AudioError:
                    raise CardError("این موسیقی بریده نشد؛ یه فایل دیگه امتحان کن.", "invalid", {"music": "بریده نشد"}) from None
                card.music_clip.save(clip.name, clip, save=False)
            card.music = song
            sound.update(start=start, end=end, fade=fade)
        # the piece it replaced (each card's own file) goes once the change is saved
        new_clip = card.music_clip.name if card.music_clip else ""
        if old_clip and old_clip != new_clip:
            storage = card.music_clip.storage
            transaction.on_commit(lambda: storage.delete(old_clip) if storage.exists(old_clip) else None)
    want = data.get("sound") if isinstance(data.get("sound"), dict) else {}
    for key in ("voice_at", "music_at"):
        if key in want:
            if want[key] not in SOUND_AT:
                raise CardError("جای پخش صدا درست نیست.", "invalid", {key: "نامعتبر"})
            sound[key] = want[key]
    has_voice, has_music = card.voice_id is not None, card.music_id is not None
    if template.get("voice") == "required":
        sound["voice_at"] = "end"
    if has_voice and has_music:
        voice_at = sound.get("voice_at", "end")
        music_at = sound.get("music_at") or ("steps" if voice_at == "end" else "end")
        if voice_at == music_at:
            if "music_at" in want and "voice_at" not in want and template.get("voice") != "required":
                voice_at = "end" if music_at == "steps" else "steps"  # (the one they just moved wins)
            else:
                music_at = "end" if voice_at == "steps" else "steps"
        sound.update(voice_at=voice_at, music_at=music_at)
    elif has_music:
        sound.setdefault("music_at", "steps")
    if not has_music:
        sound.pop("music_at", None)
    card.sound = sound


def create_card(user, data: dict) -> Card:
    p = services.creator(user)
    data = data if isinstance(data, dict) else {}
    template = BY_ID.get(str(data.get("template") or ""))
    if template is None:
        raise CardError("این قالب پیدا نشد.", "invalid", {"template": "قالب نامعتبر"})
    purpose = str(data.get("purpose") or "")
    if purpose not in template["purposes"]:
        raise CardError("این قالب برای این مناسبت نیست؛ یکی دیگه انتخاب کن.", "invalid", {"purpose": "مناسبت نامعتبر"})
    about = clean_about(data.get("about"))
    photos = _photos(p, data.get("photos"), template)
    voice = _voice(p, data.get("voice"))
    if template["voice"] == "required" and voice is None:
        raise CardError("این قالب با صدای خودت ساخته می‌شه؛ اول یه صدا ضبط کن.", "invalid", {"voice": "صدا لازم است."})
    look = data.get("look") if data.get("look") in LOOKS else "neu"
    content = written(purpose, about)
    content["photos"] = photos
    # (their own letter: the receiver's page adds no greeting line of ours above it)
    content["letter_own"] = bool(about.get("message"))
    card = Card(
        owner=p, template=template["id"], purpose=purpose, about=about, content=content, voice=voice, look=look, token=_secrets.token_urlsafe(12),
        expires_at=timezone.now() + timedelta(days=card_days()),
    )
    _sound(card, data, template)
    card.save()
    if data.get("ai") is True:
        start_ai(card)
    return card


def card_days() -> int:
    """How long a new card's link opens (GM_CARD_DAYS, «بردینو ادمین»; 90 days)."""
    try:
        return min(max(int(services.setting("GM_CARD_DAYS") or 90), 1), 3650)
    except (TypeError, ValueError):
        return 90


def expired(card: Card) -> bool:
    return bool(card.expires_at and card.expires_at <= timezone.now())


def link_state(card: Card) -> str:
    """on · off (the maker turned it off) · expired (its 3 months are over: it never opens again)."""
    if expired(card):
        return "expired"
    return "off" if card.status == Card.Status.PAUSED else "on"


LIVE = (Card.Status.ACTIVE, Card.Status.PAUSED)


def owned(user, card_id, lock: bool = False) -> Card:
    p = services.creator(user)
    qs = Card.objects.select_for_update(of=("self",)) if lock else Card.objects
    try:
        return qs.select_related("voice", "music").get(pk=card_id, owner=p)
    except (Card.DoesNotExist, ValueError):
        raise CardError("این کارت پیدا نشد.", "not_found") from None


def my_cards(user):
    p = services.creator(user)
    return Card.objects.filter(owner=p, status__in=LIVE).select_related("voice", "music").order_by("-create_time")


def update_card(user, card_id, data: dict) -> Card:
    data = data if isinstance(data, dict) else {}
    with transaction.atomic():
        card = owned(user, card_id, lock=True)
        if card.status not in LIVE:
            raise CardError("این کارت بسته شده است.", "invalid")
        # (2026-12-14) the link switch: off and on again, but an expired card stays closed
        if data.get("link") in ("on", "off"):
            if data["link"] == "on" and expired(card):
                raise CardError("سه ماه این کارت تموم شده و لینکش دیگه باز نمی‌شه.", "expired")
            card.status = Card.Status.ACTIVE if data["link"] == "on" else Card.Status.PAUSED
        content = dict(card.content)
        errors = {}
        for key, limit, multi in (("title", TITLE_MAX, False), ("letter", MESSAGE_MAX, True), ("sign_off", SIGN_MAX, False), ("voice_label", VOICE_LABEL_MAX, False)):
            if key in data:
                try:
                    content[key] = clean_text(data[key], limit, key, required=key in ("title", "letter"), multiline=multi)
                except CardError as exc:
                    errors.update(exc.errors)
        if "letter" in data and not errors.get("letter") and content.get("letter") != (card.content or {}).get("letter"):
            content["letter_own"] = True  # (they rewrote it: theirs now)
        if "photos" in data:
            try:
                content["photos"] = _photos(card.owner, data["photos"], BY_ID.get(card.template))
            except CardError as exc:
                errors.update(exc.errors)
        if errors:
            raise CardError("چند متن درست نیست.", "invalid", errors)
        if "voice" in data:
            card.voice = _voice(card.owner, data["voice"])
        if BY_ID[card.template]["voice"] == "required" and card.voice is None:
            raise CardError("این قالب بدون صدا نمی‌شه.", "invalid", {"voice": "صدا لازم است."})
        if "look" in data and data["look"] in LOOKS:
            card.look = data["look"]
        if "music" in data or "sound" in data or "voice" in data:
            _sound(card, data, BY_ID[card.template])
        card.content = content
        card.save(update_fields=["content", "voice", "music", "music_clip", "sound", "look", "status", "update_time"])
    return card


def _images_in_use(p, names: set[str]) -> set[str]:
    """Which of these uploads something else of this maker still shows: another card, a game's
    draft or any of its versions, a published game's cover or clue picture."""
    from apps.gamemaster import schema  # pylint: disable=import-outside-toplevel
    from apps.gamemaster.models import Game, GameVersion  # pylint: disable=import-outside-toplevel
    from apps.missions.models import Mystery, MysteryStep  # pylint: disable=import-outside-toplevel

    used: set[str] = set()
    for content in Card.objects.filter(owner=p).values_list("content", flat=True):
        used |= {ph.get("name") for ph in (content or {}).get("photos") or [] if isinstance(ph, dict)}
    definitions = list(Game.objects.filter(owner=p).values_list("draft", flat=True))
    definitions += list(GameVersion.objects.filter(game__owner=p).values_list("definition", flat=True))
    for d in definitions:
        try:
            used |= schema.images(d or {})
        except (AttributeError, TypeError):
            used |= {n for n in names if n in json.dumps(d)}  # (an odd old draft: look for the name anywhere)
    used |= set(Mystery.objects.filter(cover__in=names).values_list("cover", flat=True))
    used |= set(MysteryStep.objects.filter(clue_image__in=names).values_list("clue_image", flat=True))
    return used & names


def delete_card(user, card_id) -> None:
    """«پاک کردن کارت» (2026-12-14): the card and everything only it used — its photos, voice, song
    and cut music, its «کارتت باز شد» notices and AI state — are deleted, files included. A photo or
    sound another card or game of the maker still uses stays. Nothing can bring it back."""
    from apps.notifications.models import NotificationLog  # pylint: disable=import-outside-toplevel

    with transaction.atomic():
        card = owned(user, card_id, lock=True)
        p, cid = card.owner, card.pk
        names = {ph["name"] for ph in (card.content or {}).get("photos") or [] if isinstance(ph, dict) and ph.get("name")}
        sounds = {v.pk: v for v in (card.voice, card.music) if v is not None}
        files = []  # (storage, name): removed once the deletion is saved
        if card.music_clip:
            files.append((card.music_clip.storage, card.music_clip.name))
        card.delete()
        for v in sounds.values():
            if not Card.objects.filter(Q(voice=v) | Q(music=v)).exists():
                files.append((v.file.storage, v.file.name))
                v.delete()
        for asset in GameAsset.objects.filter(owner=p, image__in=names - _images_in_use(p, names)):
            files.append((asset.image.storage, asset.image.name))
            asset.delete()
        NotificationLog.objects.filter(url=f"/pwa/gm/cards/{cid}").delete()

        def remove():
            cache.delete(_ai_key(cid))
            for storage, name in files:
                try:
                    if storage.exists(name):
                        storage.delete(name)
                except Exception:  # pylint: disable=broad-except
                    pass  # (a file already gone is fine)

        transaction.on_commit(remove)


# ── voice notes ──

# (sniffed kind → stored extension); what the browser recorded (webm/ogg/mp4) or a phone's file
_VOICE_KINDS = {"webm": "webm", "ogg": "ogg", "mp4": "m4a", "mp3": "mp3", "wav": "wav"}


def sniff_audio(head: bytes) -> str | None:
    if head.startswith(b"\x1a\x45\xdf\xa3"):
        return "webm"
    if head.startswith(b"OggS"):
        return "ogg"
    if len(head) >= 12 and head[4:8] == b"ftyp":
        return "mp4"
    if head.startswith(b"ID3") or (len(head) > 1 and head[0] == 0xFF and (head[1] & 0xE0) == 0xE0):
        return "mp3"
    if head.startswith(b"RIFF") and head[8:12] == b"WAVE":
        return "wav"
    return None


def upload_voice(user, upload, seconds, role: str = "voice") -> CardVoice:
    p = services.creator(user)
    if upload is None:
        raise CardError("صدایی فرستاده نشد.", "invalid")
    if role == CardVoice.Role.MUSIC:
        return _upload_music(p, upload)
    if upload.size > VOICE_MAX_BYTES:
        raise CardError("این صدا خیلی بزرگه؛ حداکثر یه دقیقه.", "invalid")
    head = upload.read(16)
    upload.seek(0)
    kind = sniff_audio(head)
    if kind is None:
        raise CardError("این فایل صدا نیست.", "invalid")
    try:
        secs = int(float(seconds or 0))
    except (TypeError, ValueError):
        secs = 0
    if secs > VOICE_MAX_SECONDS + 2:
        raise CardError("حداکثر یه دقیقه صدا.", "invalid")
    mine = CardVoice.objects.filter(owner=p)
    if mine.count() >= VOICES_TOTAL or mine.filter(create_time__gte=timezone.now() - timezone.timedelta(days=1)).count() >= VOICES_PER_DAY:
        raise CardError("امروز صدای زیادی فرستادی؛ فردا دوباره امتحان کن.", "limit")
    upload.name = f"voice.{_VOICE_KINDS[kind]}"
    return CardVoice.objects.create(owner=p, file=upload, kind=kind, seconds=max(0, min(secs, VOICE_MAX_SECONDS)))


def _upload_music(p, upload) -> CardVoice:
    """A whole song (mp3, m4a, ogg, wav, flac…), measured by ffprobe — its length is never the browser's."""
    if not audio.available():
        raise CardError("افزودن موسیقی الان در دسترس نیست.", "unavailable")
    if upload.size > MUSIC_MAX_BYTES:
        raise CardError(f"این آهنگ خیلی بزرگه؛ حداکثر {MUSIC_MAX_BYTES // (1024 * 1024)} مگابایت.", "invalid")
    head = upload.read(16)
    upload.seek(0)
    kind = sniff_audio(head) or ("flac" if head.startswith(b"fLaC") else None)
    if kind is None:
        raise CardError("این فایل آهنگ نیست.", "invalid")
    try:
        secs = audio.duration(upload)
    except audio.AudioError:
        raise CardError("این آهنگ باز نشد؛ یه فایل دیگه امتحان کن.", "invalid") from None
    if secs > MUSIC_MAX_SECONDS + 1:
        raise CardError(f"این آهنگ خیلی بلنده؛ حداکثر {MUSIC_MAX_SECONDS // 60} دقیقه.", "invalid")
    if secs < CLIP_MIN:
        raise CardError(f"این آهنگ خیلی کوتاهه؛ حداقل {CLIP_MIN} ثانیه.", "invalid")
    mine = CardVoice.objects.filter(owner=p)
    if mine.count() >= VOICES_TOTAL or mine.filter(create_time__gte=timezone.now() - timezone.timedelta(days=1)).count() >= VOICES_PER_DAY:
        raise CardError("امروز فایل صوتی زیادی فرستادی؛ فردا دوباره امتحان کن.", "limit")
    upload.name = f"song.{_VOICE_KINDS.get(kind, kind)}"
    return CardVoice.objects.create(owner=p, file=upload, kind=kind, seconds=max(1, round(secs)), role=CardVoice.Role.MUSIC)


# ── what the receiver sees ──


def _photo_payload(content: dict) -> list[dict]:
    from django.core.files.storage import default_storage  # pylint: disable=import-outside-toplevel

    return [
        {"name": ph["name"], "url": default_storage.url(ph["name"]), "caption": ph.get("caption") or "", **({"date": ph["date"]} if ph.get("date") else {})}
        for ph in content.get("photos") or []
    ]


def public_payload(card: Card) -> dict:
    c = card.content or {}
    return {
        "template": card.template,
        "purpose": card.purpose,
        "look": card.look,
        "to": card.about.get("to") or "",
        "from": card.about.get("from") or "",
        "title": c.get("title") or "",
        "letter": c.get("letter") or "",
        "own_letter": bool(c.get("letter_own")),
        "sign_off": c.get("sign_off") or "",
        "voice_label": c.get("voice_label") or VOICE_LABEL,
        "photos": _photo_payload(c),
        "voice": {"url": card.voice.file.url, "seconds": card.voice.seconds, "at": _sound_at(card, "voice")} if card.voice_id else None,
        "music": {"url": card.music_clip.url, "seconds": round(float(card.sound.get("end", 0)) - float(card.sound.get("start", 0)), 2), "at": _sound_at(card, "music")} if card.music_id and card.music_clip else None,
    }


def _sound_at(card: Card, which: str) -> str:
    s = card.sound or {}
    if which == "voice":
        return s.get("voice_at") or "end"
    return s.get("music_at") or "steps"


def owner_payload(card: Card) -> dict:
    return {
        "id": str(card.pk),
        "template": card.template,
        "purpose": card.purpose,
        "about": card.about,
        "look": card.look,
        "token": card.token,
        "status": card.status,
        "link": link_state(card),
        "expires_at": card.expires_at,
        "opens": card.opens,
        "first_opened_at": card.first_opened_at,
        "create_time": card.create_time,
        "voice_id": str(card.voice_id) if card.voice_id else None,
        # (the whole song and the chosen piece, so the maker can trim it again)
        "music": {
            "id": str(card.music_id),
            "url": card.music.file.url,
            "seconds": card.music.seconds,
            "start": card.sound.get("start", 0),
            "end": card.sound.get("end", 0),
            "fade": card.sound.get("fade", True),
        }
        if card.music_id
        else None,
        "card": public_payload(card),
        "ai": ai_state(card),
    }


SEEN_SECONDS = 6 * 3600


def open_card(token: str, viewer=None, visitor: str = "") -> Card:
    """The card behind a link (only while it is open). A first open by someone else tells its maker.
    `visitor` (the address and browser, hashed here) counts one person once per SEEN_SECONDS: a
    reload or the page fetching again is not another open."""
    try:
        card = Card.objects.select_related("voice", "music", "owner__user").get(token=str(token)[:32], status__in=LIVE)
    except Card.DoesNotExist:
        raise CardError("این کارت پیدا نشد یا پاک شده.", "not_found") from None
    if expired(card):
        raise CardError("این کارت تموم شده؛ لینک هر کارت سه ماه باز می‌مونه.", "expired")
    if card.status == Card.Status.PAUSED:
        raise CardError("سازندهٔ این کارت فعلاً لینکش رو خاموش کرده.", "closed")
    if viewer is not None and getattr(viewer, "is_authenticated", False) and card.owner.user_id == viewer.pk:
        return card  # (the maker looking at their own card is not an open)
    if visitor:
        seen = f"gm-card-seen:{card.pk}:{hashlib.sha256(visitor.encode()).hexdigest()[:24]}"
        if not cache.add(seen, 1, SEEN_SECONDS):
            return card
    first = Card.objects.filter(pk=card.pk, first_opened_at__isnull=True).update(first_opened_at=timezone.now(), opens=F("opens") + 1)
    if not first:
        Card.objects.filter(pk=card.pk).update(opens=F("opens") + 1)
    else:
        _tell_maker(card)
    return card


def _tell_maker(card: Card):
    from apps.notifications import services as notifications  # pylint: disable=import-outside-toplevel

    try:
        name = card.about.get("to") or "دوستت"
        notifications.queue(card.owner.user.customer, "account", "کارتت باز شد 💌", f"{name} کارتی که براش ساختی رو باز کرد.", url=f"/pwa/gm/cards/{card.pk}")
    except Exception:  # pylint: disable=broad-except
        pass  # a notice is a courtesy


# ── AI writing (the same writer and daily allowance as a game's texts) ──

STALE_SECONDS = 180


def _ai_key(card_id) -> str:
    return f"gm-card-ai:{card_id}"


def _fingerprint(content: dict) -> str:
    return hashlib.sha256(json.dumps(content, sort_keys=True, ensure_ascii=False).encode()).hexdigest()


def ai_fields(card: Card) -> list[tuple]:
    return [f for f in AI_FIELDS if not (f[0] == "letter" and card.about.get("message"))]


def ai_state(card: Card) -> dict | None:
    entry = cache.get(_ai_key(card.pk))
    if not entry:
        return None
    out = {k: entry.get(k) for k in ("state", "reason", "kept", "total")}
    if out["state"] == "writing" and timezone.now().timestamp() - entry.get("at", 0) > STALE_SECONDS:
        out.update(state="failed", reason="timeout")
    out["again"] = out["state"] != "writing" and ai_writer.available() and ai_writer.left_today(card.owner.user) > 0
    return out


def start_ai(card: Card, again: bool = False) -> dict:
    entry = {"state": "writing", "base": _fingerprint(card.content), "again": again, "at": timezone.now().timestamp()}
    if not ai_writer.available():
        entry.update(state="failed", reason="unavailable")
    elif not ai_writer._take(card.owner.user):  # pylint: disable=protected-access
        entry.update(state="failed", reason="limit")
    cache.set(_ai_key(card.pk), entry, 24 * 3600)
    if entry["state"] == "writing":
        from apps.gamemaster.tasks import gamemaster_card_ai_write  # pylint: disable=import-outside-toplevel

        card_id = str(card.pk)
        transaction.on_commit(lambda: gamemaster_card_ai_write.delay(card_id))
    return entry


def ai_again(user, card_id) -> Card:
    card = owned(user, card_id)
    state = ai_state(card)
    if state and state["state"] == "writing":
        raise CardError("هنوز داره می‌نویسه؛ چند ثانیه صبر کن.", "locked")
    if not ai_writer.available():
        raise CardError("نوشتن با هوش مصنوعی الان در دسترس نیست.", "unavailable")
    if ai_writer.left_today(user) <= 0:
        raise CardError("سهم امروزت از نوشتن با هوش مصنوعی تموم شده؛ فردا دوباره امتحان کن.", "limit")
    start_ai(card, again=True)
    return card


def _purpose_label(pid: str) -> str:
    return next((p["label"] for p in PURPOSES if p["id"] == pid), pid)


def ai_request(card: Card, again: bool) -> dict:
    a = card.about
    form = {
        "نوع": f"کارت پستال دیجیتال (قالب «{BY_ID[card.template]['name']}»)",
        "مناسبت": _purpose_label(card.purpose),
        "اسمش": a.get("to") or "",
        "اسم سازنده": a.get("from") or "",
        "نسبت": RELATIONS.get(a.get("relation"), ""),
        "لحن": TONES.get(a.get("tone"), ""),
    }
    if a.get("mention"):
        form["چیزی که سازنده خواست توی متن بیاد"] = a["mention"]
    if a.get("message"):
        form["نامهٔ خود سازنده (دست نخورد)"] = a["message"]
    fields = []
    for key, job, limit in ai_fields(card):
        keep = [a["from"]] if key == "sign_off" and a.get("from") else []
        fields.append({"key": key, "job": job, "now": (card.content or {}).get(key) or "", "max": limit, "keep": keep})
    return {"template": f"card_{card.template}", "form": form, "secrets": [], "fields": fields, "again": again}


def ai_check(card: Card, texts: dict) -> dict:
    accepted = {}
    for key, _job, limit in ai_fields(card):
        text = texts.get(key)
        if not isinstance(text, str):
            continue
        text = text.replace("ي", "ی").replace("ك", "ک").strip()
        if not text or len(text) > limit or any(c in text for c in "[]{}<>") or _URL.search(text) or _CONTROL.search(text):
            continue
        if key == "sign_off" and card.about.get("from") and card.about["from"] not in text:
            continue
        accepted[key] = text
    return accepted


def run_ai(card_id) -> dict:
    key = _ai_key(card_id)
    entry = cache.get(key) or {}
    try:
        card = Card.objects.select_related("owner__user").get(pk=card_id)
    except Card.DoesNotExist:
        return {"state": "failed", "reason": "gone"}

    def finish(**kw):
        entry.update(kw)
        cache.set(key, entry, 24 * 3600)
        return entry

    status, body = ai_writer._call("/write", ai_request(card, bool(entry.get("again"))))  # pylint: disable=protected-access
    if status != 200 or not isinstance(body.get("texts"), dict):
        reason = {422: "refused", 429: "busy", 503: "unavailable"}.get(status, "writer")
        return finish(state="failed", reason=reason)
    accepted = ai_check(card, body["texts"])
    total = len(ai_fields(card))
    if not accepted:
        return finish(state="failed", reason="checks", kept=0, total=total)
    with transaction.atomic():
        card = Card.objects.select_for_update().get(pk=card_id)
        if _fingerprint(card.content) != entry.get("base"):
            return finish(state="failed", reason="edited", kept=0, total=total)
        card.content = dict(card.content, **accepted)
        card.save(update_fields=["content", "update_time"])
    return finish(state="done", reason="", kept=len(accepted), total=total)
