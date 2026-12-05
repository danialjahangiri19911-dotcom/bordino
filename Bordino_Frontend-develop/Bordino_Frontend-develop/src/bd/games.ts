import type { IconName } from "./Icon";
import { R } from "./ui";

export interface GameEntry {
	id: "sudoku" | "game2048" | "hokm" | "crash" | "chicken" | "pantomime" | "dowr" | "spy" | "hafez" | "tarot";
	name: string;
	tag: string;
	blurb: string;
	icon: IconName;
	/** The game's own logo (public/bd/games), drawn for it; else the icon is shown. */
	logo?: string;
	/** A card picture per look (public/bd/games/art/<neu|brutal|neon>/<id>.webp; the owner's approved
	 * sets bordino-approved-smorfi / -adventure / -neon, 2026-12-02): the whole picture is the card's cover. */
	art?: boolean;
	group: "puzzle" | "arcade" | "party" | "fal";
	href: string;
	/** What playing does to the coins (the card says it before the game opens): «coins» pays coins for
	 * a win, «score» keeps only the game's own score, «bet» wins bet × multiplier, «none» pays nothing,
	 * «free» costs and pays nothing. */
	pays: "coins" | "score" | "bet" | "none" | "free";
	/** The server's name for its price (wallet/games/prices/), when it has one. */
	price?: "sudoku" | "game_2048" | "pantomime" | "dowr" | "spy" | "hokm" | "crash" | "chicken";
}

/** The games this app really has (each opens its own engine). */
export const GAMES: GameEntry[] = [
	{ id: "sudoku", name: "سودوکو", tag: "تمرکز", blurb: "چالش اعداد و تمرکز", icon: "puzzle", art: true, group: "puzzle", href: R.sudoku, pays: "none", price: "sudoku" }, // (free since 2026-11-30: a free game pays no coins)
	{ id: "game2048", name: "۲۰۴۸", tag: "اعداد", blurb: "ترکیب عددها و ساختن رکورد", icon: "grid-2x2", art: true, group: "puzzle", href: R.game2048, pays: "score", price: "game_2048" },
	// «حکم» (2026-12-04): the supplied browser game (public/bd/hokm), one player with three bots; its saved
	// match is kept per account on the phone. Since 2026-12-05 a new match costs its entry fee (20 coins,
	// GameConfiguration «hokm», editable in «بردینو ادمین»), like the other paid games; continuing one is free.
	{ id: "hokm", name: "حکم", tag: "یک نفر با سه ربات", blurb: "دو تیم دونفره؛ بازی تا ۳، ۵ یا ۷ امتیاز", icon: "layers", art: true, group: "puzzle", href: R.hokm, pays: "none", price: "hokm" },
	{ id: "crash", name: "انفجار", tag: "آرکید", blurb: "ضریب بالا می‌رود؛ قبل از انفجار برداشت کن", icon: "rocket", art: true, logo: "/bd/games/crash-logo.svg", group: "arcade", href: R.crash, pays: "bet", price: "crash" },
	{ id: "chicken", name: "مرغ فراری", tag: "آرکید", blurb: "از خیابان رد شو و ضریب را بالا ببر", icon: "bird", art: true, logo: "/bd/games/chicken-logo.svg", group: "arcade", href: R.chicken, pays: "bet", price: "chicken" },
	{ id: "pantomime", name: "پانتومیم", tag: "دو تیم یا بیشتر · یک گوشی", blurb: "بازی گروهی با یک گوشی؛ فقط با حرکت", icon: "drama", art: true, group: "party", href: R.pantomime, pays: "none", price: "pantomime" },
	{ id: "dowr", name: "دُور", tag: "۴ تا ۱۲ نفر · یک گوشی", blurb: "حدس کلمه با توضیح؛ تیم‌های دونفره، یک گوشی", icon: "messages-square", art: true, group: "party", href: R.dowr, pays: "none", price: "dowr" },
	{ id: "spy", name: "جاسوس", tag: "۴ تا ۲۰ نفر · یک گوشی", blurb: "یک کلمه، چند نگاه مشکوک؛ جاسوس را پیدا کنید", icon: "scan-face", art: true, group: "party", href: R.spy, pays: "none", price: "spy" },
	// «فال» (2026-11-26: on the hidden home page before): free, nothing charged or paid.
	{ id: "hafez", name: "فال حافظ", tag: "فال", blurb: "نیت کن و غزلت را بخوان", icon: "book-open", art: true, group: "fal", href: R.hafez, pays: "free" },
	{ id: "tarot", name: "فال تاروت", tag: "فال", blurb: "کارت‌ها را بکش و تعبیرش را ببین", icon: "sparkles", art: true, group: "fal", href: R.tarot, pays: "free" },
];

/** «معمای شهری» cards with their own picture per look (same folders), by the mystery's id on the live
 * server, or by its title (another server: the test stack). Others keep an uploaded cover or the pin. */
const MYSTERY_ART: Record<string, string> = {
	"60d6ff08-44f4-453e-8d96-c7db155c4a80": "m-tehran-years",
	"6e9e4dcb-0cc8-4c5a-af8e-3d90e73b00ed": "m-abbasabad-names",
	"321f64c3-f5d7-4366-a3ef-314e11be079b": "m-akasbashi-notebook",
	"سال‌شمار تهران": "m-tehran-years",
	"اسم‌های گم‌شدهٔ عباس‌آباد": "m-abbasabad-names",
	"دفترچهٔ عکاس‌باشی": "m-akasbashi-notebook",
};
export const mysteryArt = (m: { id: string; title: string }) => MYSTERY_ART[m.id] ?? MYSTERY_ART[m.title.trim()] ?? null;

/** A card picture's address for the chosen look. */
export const cardArt = (style: string, name: string) => `/bd/games/art/${style}/${name}.webp`;
