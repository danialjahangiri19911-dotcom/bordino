// Plain paths (the same as R in ../ui): this file is read by the server page too (src/app/page.tsx),
// and a "use client" module's values cannot be read there.
import type { GameEntry } from "../games";

/**
 * The games as the landing page introduces them (2026-12-10): the carousel's phone screens and, under
 * it, one section per game (its address is lottery.bordino.co/#<id>, so a game can be shared).
 *
 * `shot`: a phone screenshot per look, public/bd/landing/shots/<neu|brutal|neon>/<shot>.webp (405×720,
 * from the light scheme of each look). Retake them when a game's screen changes a lot.
 * `game`: the GameEntry id whose live price a signed-in visitor sees; without one, `cost` is the line.
 * Prices are never written here: the owner changes them in «بردینو ادمین».
 */
export interface LandingGame {
	id: string;
	name: string;
	/** The small line on the carousel card */
	tag: string;
	/** The section's opening sentence */
	intro: string;
	players: string;
	/** How to play, in order */
	steps: string[];
	href: string;
	shot: string;
	game?: GameEntry["id"];
	/** The cost line when there is no live price (signed out, or a game without one) */
	cost: string;
}

const SIGNED_OUT_COST = "هزینهٔ ورود را بعد از ورود به بردینو، روی کارت همین بازی می‌بینی.";

export const LANDING_GAMES: LandingGame[] = [
	{
		id: "dowr",
		name: "دُور",
		tag: "گروهی · ۴ تا ۱۲ نفر",
		intro: "حدس کلمه با توضیح؛ تیم‌های دونفره و فقط یک گوشی. هرچه هم‌تیمی‌ات زودتر حدس بزند، امتیاز بیشتری می‌گیرید.",
		players: "۴ تا ۱۲ نفر، تیم‌های دونفره، یک گوشی",
		steps: [
			"تیم‌های دونفره بسازید؛ هم‌تیمی‌ها روبه‌روی هم می‌نشینند.",
			"نوبت هر کس که شد، کلمه را بدون گفتن خودِ کلمه توضیح می‌دهد.",
			"جواب زودتر یعنی امتیاز بیشتر؛ هر تعویض کلمه امتیاز کم می‌کند.",
			"اگر بمب روشن است، گوشی را زود تحویل بده تا در دست تیمت منفجر نشود.",
			"بعد از همهٔ دورها، تیمی که امتیاز بیشتری دارد برنده است.",
		],
		href: "/pwa/dowr",
		shot: "dowr",
		game: "dowr",
		cost: SIGNED_OUT_COST,
	},
	{
		id: "pantomime",
		name: "پانتومیم",
		tag: "گروهی · دو تیم یا بیشتر",
		intro: "کلمه را فقط با حرکت نشان بده؛ بدون حرف و بدون صدا. یک گوشی برای همه کافی است.",
		players: "دو تیم یا بیشتر، یک گوشی",
		steps: [
			"تیم‌ها و اسم بازیکن‌ها را وارد کنید.",
			"هر تیم قبل از دیدن کلمه، موضوع و سختیِ نوبتش را انتخاب می‌کند.",
			"اجراکننده کلمه را روی گوشی می‌بیند و فقط با حرکت نشانش می‌دهد.",
			"سختی و موضوع امتیاز را تعیین می‌کنند؛ جواب سریع‌تر پاداش بیشتری دارد.",
		],
		href: "/pwa/pantomime",
		shot: "pantomime",
		game: "pantomime",
		cost: SIGNED_OUT_COST,
	},
	{
		id: "spy",
		name: "جاسوس",
		tag: "گروهی · ۴ تا ۲۰ نفر",
		intro: "همه یک کلمه را می‌بینند، جز جاسوس. با سؤال و جواب، جاسوس را پیدا کنید پیش از آنکه او کلمه را بفهمد.",
		players: "۴ تا ۲۰ نفر، یک گوشی",
		steps: [
			"گوشی دست‌به‌دست می‌چرخد و هر کس پنهانی کارت خودش را می‌بیند.",
			"بدون گفتن خودِ کلمه، از هم سؤال بپرسید.",
			"جاسوس وانمود می‌کند کلمه را می‌داند و سعی می‌کند لو نرود.",
			"وقتی آماده شدید، رأی بدهید که جاسوس کیست.",
		],
		href: "/pwa/spy",
		shot: "spy",
		game: "spy",
		cost: SIGNED_OUT_COST,
	},
	{
		id: "hokm",
		name: "حکم",
		tag: "کارتی · تو و سه ربات",
		intro: "بازی کارتیِ محبوب ایرانی؛ تو و یارت در برابر دو حریف. حاکم خالِ حکم را انتخاب می‌کند.",
		players: "یک نفر، با سه ربات (یک یار و دو حریف)",
		steps: [
			"طول بازی را انتخاب کن: ۳، ۵ یا ۷ امتیاز.",
			"حاکم با دیدن پنج کارت اول، خالِ حکم را تعیین می‌کند.",
			"هر دست از خالِ زمین پیروی کن؛ حکم از همهٔ خال‌ها بالاتر است.",
			"تیمی که هفت دست را ببرد، آن دور را برده است.",
		],
		href: "/pwa/hokm",
		shot: "hokm",
		game: "hokm",
		cost: SIGNED_OUT_COST,
	},
	{
		id: "sudoku",
		name: "سودوکو",
		tag: "تک‌نفره · تمرکز",
		intro: "جدول ۹×۹ را با عددهای ۱ تا ۹ پر کن؛ بدون تکرار در هیچ سطر، ستون و مربعی.",
		players: "تک‌نفره",
		steps: [
			"سطح را انتخاب کن: آسان، متوسط یا سخت.",
			"هر سطح زمان و تعداد «کمک» خودش را دارد.",
			"«کمک» همیشه عدد درست را در خانه می‌گذارد.",
			"سه اشتباه یعنی پایان بازی؛ با دقت پیش برو.",
		],
		href: "/pwa/sudoku",
		shot: "sudoku",
		game: "sudoku",
		cost: SIGNED_OUT_COST,
	},
	{
		id: "2048",
		name: "۲۰۴۸",
		tag: "تک‌نفره · اعداد",
		intro: "کاشی‌ها را بکش تا عددهای یکسان یکی شوند و به ۲۰۴۸ برسی.",
		players: "تک‌نفره",
		steps: [
			"انگشتت را بکش؛ همهٔ کاشی‌ها به همان سمت می‌روند.",
			"دو کاشیِ هم‌عدد که به هم برسند، یکی می‌شوند.",
			"بعد از هر حرکت یک کاشیِ تازه می‌آید؛ جدول را پر نکن.",
			"حرکت اشتباه؟ «برگشت یک حرکت» با سکه.",
		],
		href: "/pwa/2048",
		shot: "game2048",
		game: "game2048",
		cost: SIGNED_OUT_COST,
	},
	{
		id: "crash",
		name: "انفجار",
		tag: "آرکید · با شرط سکه",
		intro: "ضریب بالا و بالاتر می‌رود؛ پیش از انفجار برداشت کن تا شرطت چند برابر شود.",
		players: "تک‌نفره",
		steps: [
			"مقدار شرطت را با سکه انتخاب کن.",
			"ضریب از ۱٫۰۰ شروع می‌کند به بالا رفتن.",
			"پیش از انفجار برداشت کن: شرط × ضریب مال توست.",
			"اگر پیش از برداشت منفجر شود، شرط از دست می‌رود.",
		],
		href: "/pwa/crash",
		shot: "crash",
		game: "crash",
		cost: "با شرط سکه؛ حداقل شرط را بعد از ورود می‌بینی.",
	},
	{
		id: "chicken",
		name: "مرغ فراری",
		tag: "آرکید · با شرط سکه",
		intro: "مرغ را از خیابان رد کن؛ هر خطی که جلو بروی، ضریب بیشتر می‌شود.",
		players: "تک‌نفره",
		steps: [
			"مقدار شرطت را با سکه انتخاب کن.",
			"مرغ را یک خط‌به‌یک خط جلو ببر؛ ضریب با هر خط بالا می‌رود.",
			"هر وقت خواستی «توقف و دریافت» را بزن: شرط × ضریب مال توست.",
			"اگر خودرو به مرغ بزند، شرط از دست می‌رود.",
		],
		href: "/pwa/chicken",
		shot: "chicken",
		game: "chicken",
		cost: "با شرط سکه؛ حداقل شرط را بعد از ورود می‌بینی.",
	},
	{
		id: "hafez",
		name: "فال حافظ",
		tag: "فال · رایگان",
		intro: "نیت کن و غزلت را با تعبیرش بخوان. تا همهٔ غزل‌ها را نبینی، غزل تکراری نمی‌آید.",
		players: "تک‌نفره",
		steps: ["نیت کن.", "فال را بگیر؛ غزل و تعبیرش می‌آید.", "هر بار غزلی تازه از دیوان حافظ."],
		href: "/pwa/hafez",
		shot: "hafez",
		game: "hafez",
		cost: "رایگان",
	},
	{
		id: "tarot",
		name: "فال تاروت",
		tag: "فال · رایگان",
		intro: "کارت‌ها را از دستهٔ برعکس انتخاب کن و تعبیرشان را بخوان.",
		players: "تک‌نفره",
		steps: ["سؤالت را در ذهن نگه دار.", "کارت‌هایت را از کل دسته انتخاب کن.", "کارت‌ها رو می‌شوند و معنی هر کدام را می‌بینی."],
		href: "/pwa/tarot",
		shot: "tarot",
		game: "tarot",
		cost: "رایگان",
	},
	{
		id: "mystery",
		name: "معمای شهری",
		tag: "در شهر · جایزهٔ سکه",
		intro: "گنج‌یابی در جاهای واقعی شهر: سرنخ را بخوان، به محل برو و معما را مرحله‌به‌مرحله حل کن.",
		players: "تک‌نفره، بیرون از خانه",
		steps: [
			"یک معما را در «دریافت سکه» انتخاب کن.",
			"سرنخ را بخوان و جایش را در شهر پیدا کن.",
			"در محل، با QR، موقعیت یا جواب یک سؤال، مرحله را ثبت کن.",
			"هر مرحله سکه دارد و پایان معما جایزهٔ بیشتری؛ اگر گیر کردی، راهنما بگیر.",
		],
		href: "/pwa/earn",
		shot: "mystery",
		cost: "رایگان؛ سکه هم جایزه می‌گیری.",
	},
	{
		id: "gamemaster",
		name: "گیم مستر",
		tag: "بازی خودت را بساز",
		intro: "برای تولد، سالگرد یا یک غافلگیری، بازیِ سرنخ‌دارِ خودت را بساز و لینکش را برای دوستت بفرست.",
		players: "تو می‌سازی؛ هر کس لینک دعوت را دارد بازی می‌کند",
		steps: [
			"یک قالب انتخاب کن؛ مثلاً «تولد معمایی».",
			"سرنخ‌ها، پیام‌ها و جای هدیه را بنویس و امتحانش کن.",
			"برای بررسی بردینو بفرست؛ بعد از تأیید، منتشرش کن.",
			"لینک دعوت یا QR را بفرست؛ فقط کسی که لینک دارد وارد بازی می‌شود.",
		],
		href: "/pwa/gm/new",
		shot: "gm",
		cost: "ساختن و امتحان کردن در خود برنامه؛ هزینهٔ انتشار را پیش از پرداخت می‌بینی.",
	},
];

export const landingShot = (style: string, shot: string) => `/bd/landing/shots/${style}/${shot}.webp`;
