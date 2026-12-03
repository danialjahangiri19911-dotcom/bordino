/**
 * The Bordino Tarot deck (the owner's handoff «bordino-tarot-claude-handoff», 2026-12-03): 78 cards with
 * fixed ids, 21 intentions («فال عمومی» first). The readings — positive / negative / balanced for each
 * intention × card — are in public/bd/tarot/readings/<intent>.json (fetched for the chosen intention);
 * the pictures per look in public/bd/tarot/<neu|brutal|neon>/<card id>.webp. Generated from the handoff.
 */
export interface TarotCardInfo {
	id: string;
	name: string;
}
export interface TarotIntent {
	id: string;
	title: string;
	group: string;
	focus: string;
	action: string;
}
export const TAROT_CARDS: TarotCardInfo[] = [
	{
		"id": "major-00-fool",
		"name": "ابله"
	},
	{
		"id": "major-01-magician",
		"name": "جادوگر"
	},
	{
		"id": "major-02-high-priestess",
		"name": "کاهنهٔ اعظم"
	},
	{
		"id": "major-03-empress",
		"name": "ملکه"
	},
	{
		"id": "major-04-emperor",
		"name": "امپراتور"
	},
	{
		"id": "major-05-hierophant",
		"name": "کاهن اعظم"
	},
	{
		"id": "major-06-lovers",
		"name": "عاشقان"
	},
	{
		"id": "major-07-chariot",
		"name": "ارابه"
	},
	{
		"id": "major-08-strength",
		"name": "قدرت"
	},
	{
		"id": "major-09-hermit",
		"name": "گوشه‌نشین"
	},
	{
		"id": "major-10-wheel-of-fortune",
		"name": "چرخ سرنوشت"
	},
	{
		"id": "major-11-justice",
		"name": "عدالت"
	},
	{
		"id": "major-12-hanged-man",
		"name": "مرد آویخته"
	},
	{
		"id": "major-13-death",
		"name": "مرگ"
	},
	{
		"id": "major-14-temperance",
		"name": "اعتدال"
	},
	{
		"id": "major-15-devil",
		"name": "شیطان"
	},
	{
		"id": "major-16-tower",
		"name": "برج"
	},
	{
		"id": "major-17-star",
		"name": "ستاره"
	},
	{
		"id": "major-18-moon",
		"name": "ماه"
	},
	{
		"id": "major-19-sun",
		"name": "خورشید"
	},
	{
		"id": "major-20-judgement",
		"name": "داوری"
	},
	{
		"id": "major-21-world",
		"name": "جهان"
	},
	{
		"id": "wands-ace",
		"name": "آس چوب‌دست"
	},
	{
		"id": "wands-two",
		"name": "دو چوب‌دست"
	},
	{
		"id": "wands-three",
		"name": "سه چوب‌دست"
	},
	{
		"id": "wands-four",
		"name": "چهار چوب‌دست"
	},
	{
		"id": "wands-five",
		"name": "پنج چوب‌دست"
	},
	{
		"id": "wands-six",
		"name": "شش چوب‌دست"
	},
	{
		"id": "wands-seven",
		"name": "هفت چوب‌دست"
	},
	{
		"id": "wands-eight",
		"name": "هشت چوب‌دست"
	},
	{
		"id": "wands-nine",
		"name": "نه چوب‌دست"
	},
	{
		"id": "wands-ten",
		"name": "ده چوب‌دست"
	},
	{
		"id": "wands-page",
		"name": "پیشکار چوب‌دست"
	},
	{
		"id": "wands-knight",
		"name": "شوالیه چوب‌دست"
	},
	{
		"id": "wands-queen",
		"name": "ملکه چوب‌دست"
	},
	{
		"id": "wands-king",
		"name": "شاه چوب‌دست"
	},
	{
		"id": "cups-ace",
		"name": "آس جام"
	},
	{
		"id": "cups-two",
		"name": "دو جام"
	},
	{
		"id": "cups-three",
		"name": "سه جام"
	},
	{
		"id": "cups-four",
		"name": "چهار جام"
	},
	{
		"id": "cups-five",
		"name": "پنج جام"
	},
	{
		"id": "cups-six",
		"name": "شش جام"
	},
	{
		"id": "cups-seven",
		"name": "هفت جام"
	},
	{
		"id": "cups-eight",
		"name": "هشت جام"
	},
	{
		"id": "cups-nine",
		"name": "نه جام"
	},
	{
		"id": "cups-ten",
		"name": "ده جام"
	},
	{
		"id": "cups-page",
		"name": "پیشکار جام"
	},
	{
		"id": "cups-knight",
		"name": "شوالیه جام"
	},
	{
		"id": "cups-queen",
		"name": "ملکه جام"
	},
	{
		"id": "cups-king",
		"name": "شاه جام"
	},
	{
		"id": "swords-ace",
		"name": "آس شمشیر"
	},
	{
		"id": "swords-two",
		"name": "دو شمشیر"
	},
	{
		"id": "swords-three",
		"name": "سه شمشیر"
	},
	{
		"id": "swords-four",
		"name": "چهار شمشیر"
	},
	{
		"id": "swords-five",
		"name": "پنج شمشیر"
	},
	{
		"id": "swords-six",
		"name": "شش شمشیر"
	},
	{
		"id": "swords-seven",
		"name": "هفت شمشیر"
	},
	{
		"id": "swords-eight",
		"name": "هشت شمشیر"
	},
	{
		"id": "swords-nine",
		"name": "نه شمشیر"
	},
	{
		"id": "swords-ten",
		"name": "ده شمشیر"
	},
	{
		"id": "swords-page",
		"name": "پیشکار شمشیر"
	},
	{
		"id": "swords-knight",
		"name": "شوالیه شمشیر"
	},
	{
		"id": "swords-queen",
		"name": "ملکه شمشیر"
	},
	{
		"id": "swords-king",
		"name": "شاه شمشیر"
	},
	{
		"id": "pentacles-ace",
		"name": "آس سکه"
	},
	{
		"id": "pentacles-two",
		"name": "دو سکه"
	},
	{
		"id": "pentacles-three",
		"name": "سه سکه"
	},
	{
		"id": "pentacles-four",
		"name": "چهار سکه"
	},
	{
		"id": "pentacles-five",
		"name": "پنج سکه"
	},
	{
		"id": "pentacles-six",
		"name": "شش سکه"
	},
	{
		"id": "pentacles-seven",
		"name": "هفت سکه"
	},
	{
		"id": "pentacles-eight",
		"name": "هشت سکه"
	},
	{
		"id": "pentacles-nine",
		"name": "نه سکه"
	},
	{
		"id": "pentacles-ten",
		"name": "ده سکه"
	},
	{
		"id": "pentacles-page",
		"name": "پیشکار سکه"
	},
	{
		"id": "pentacles-knight",
		"name": "شوالیه سکه"
	},
	{
		"id": "pentacles-queen",
		"name": "ملکه سکه"
	},
	{
		"id": "pentacles-king",
		"name": "شاه سکه"
	}
];
export const TAROT_INTENTS: TarotIntent[] = [
	{
		"id": "general",
		"title": "فال عمومی",
		"group": "عمومی",
		"focus": "چیزی که این روزها بیشتر به توجه نیاز دارد",
		"action": "یک اولویت کوچک برای امروز انتخاب کن"
	},
	{
		"id": "intent-01",
		"title": "عشق و رابطهٔ فعلی",
		"group": "رابطه",
		"focus": "کیفیت گفت‌وگو و اعتماد",
		"action": "گفت‌وگو دربارهٔ یک نیاز مشخص"
	},
	{
		"id": "intent-02",
		"title": "آشنایی و رابطهٔ تازه",
		"group": "رابطه",
		"focus": "شناخت تدریجی و آمادگی برای صمیمیت",
		"action": "تعیین یک مرز در اولین گفت‌وگو"
	},
	{
		"id": "intent-03",
		"title": "بازگشت به رابطهٔ پیشین",
		"group": "رابطه",
		"focus": "امکان تغییر الگوی قبلی",
		"action": "مقایسهٔ قول تازه با یک تغییر قابل مشاهده"
	},
	{
		"id": "intent-04",
		"title": "احساس طرف مقابل",
		"group": "رابطه",
		"focus": "تفاوت میان رفتار قابل مشاهده و حدس",
		"action": "طرح یک سؤال بدون پیش‌داوری"
	},
	{
		"id": "intent-05",
		"title": "آینده و تعهد رابطه",
		"group": "رابطه",
		"focus": "هماهنگی هدف‌ها و آمادگی برای تعهد",
		"action": "مطرح کردن یک انتظار مشخص برای آینده"
	},
	{
		"id": "intent-06",
		"title": "جدایی و عبور از رابطه",
		"group": "رابطه",
		"focus": "پذیرش فقدان و بازسازی زندگی روزمره",
		"action": "برنامه‌ریزی یک فعالیت حمایتی در هفته"
	},
	{
		"id": "intent-07",
		"title": "دوستی و اعتماد",
		"group": "روابط",
		"focus": "دوطرفه بودن حمایت و رعایت مرز",
		"action": "درخواست روشن برای کمک یا فاصله"
	},
	{
		"id": "intent-08",
		"title": "خانواده و حل اختلاف",
		"group": "روابط",
		"focus": "شنیدن نیازهای متفاوت با حفظ مرز",
		"action": "انتخاب زمان آرام برای یک گفت‌وگوی کوتاه"
	},
	{
		"id": "intent-09",
		"title": "شغل و مسیر حرفه‌ای",
		"group": "کار و یادگیری",
		"focus": "هم‌راستایی مهارت و مسیر مطلوب",
		"action": "تعریف یک مهارت برای تمرین این ماه"
	},
	{
		"id": "intent-10",
		"title": "تغییر کار یا موقعیت تازه",
		"group": "کار و یادگیری",
		"focus": "سنجش تناسب گزینه‌های شغلی",
		"action": "پرسیدن دربارهٔ وظایف و معیار موفقیت"
	},
	{
		"id": "intent-11",
		"title": "کسب‌وکار و پروژه",
		"group": "کار و یادگیری",
		"focus": "امکان آزمودن ایده در مقیاس کوچک",
		"action": "طراحی یک آزمایش محدود برای ایده"
	},
	{
		"id": "intent-12",
		"title": "پول و مدیریت منابع",
		"group": "کار و یادگیری",
		"focus": "عادت‌های خرج و برنامه‌ریزی",
		"action": "ثبت مخارج معمول برای شناخت الگو"
	},
	{
		"id": "intent-13",
		"title": "تحصیل و یادگیری",
		"group": "کار و یادگیری",
		"focus": "ریتم مطالعه و انتخاب روش مناسب",
		"action": "انجام یک تمرین کوتاه و بازبینی نتیجه"
	},
	{
		"id": "intent-14",
		"title": "مهاجرت یا جابه‌جایی",
		"group": "تصمیم",
		"focus": "سازگاری و هزینهٔ تغییر محیط",
		"action": "نوشتن فهرست نیازهای عملی محل جدید"
	},
	{
		"id": "intent-15",
		"title": "انتخاب میان دو راه",
		"group": "تصمیم",
		"focus": "معیار انتخاب و امکان بازگشت",
		"action": "نوشتن هزینه و فایدهٔ نزدیک هر راه"
	},
	{
		"id": "intent-16",
		"title": "شروع یک مسیر تازه",
		"group": "تصمیم",
		"focus": "آمادگی برای آزمایش بدون تعهد سنگین",
		"action": "انتخاب یک آزمایش کوتاه برای مسیر"
	},
	{
		"id": "intent-17",
		"title": "مانع و گره فعلی",
		"group": "تصمیم",
		"focus": "فرق میان مانع واقعی و فرض ذهنی",
		"action": "آزمودن یک فرض دربارهٔ مانع"
	},
	{
		"id": "intent-18",
		"title": "رشد شخصی و خودشناسی",
		"group": "خودشناسی",
		"focus": "دیدن الگوهای تکراری و امکان تغییر",
		"action": "ثبت یک موقعیت و واکنش خود در آن"
	},
	{
		"id": "intent-19",
		"title": "آرامش و تعادل روزمره",
		"group": "خودشناسی",
		"focus": "تعادل میان انرژی، وظایف و استراحت",
		"action": "خالی کردن یک بازه برای استراحت"
	},
	{
		"id": "intent-20",
		"title": "جهت‌گیری کلی روزهای پیش رو",
		"group": "خودشناسی",
		"focus": "تمرکز بر اولویت قابل پیگیری",
		"action": "انتخاب یک اولویت برای روزهای نزدیک"
	}
];
