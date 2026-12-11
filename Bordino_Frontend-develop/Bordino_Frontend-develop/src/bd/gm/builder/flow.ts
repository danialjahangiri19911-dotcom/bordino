/** The personal builder's four steps (2026-12-11) and where each of the server's problems is fixed. */

import type { Definition, Stage, StageType } from "../api";

export type BuilderStep = "choose" | "personalize" | "test" | "share";

export const STEPS: { key: BuilderStep; label: string; short: string }[] = [
	{ key: "choose", label: "انتخاب تجربه", short: "انتخاب" },
	{ key: "personalize", label: "شخصی‌سازی", short: "شخصی‌سازی" },
	{ key: "test", label: "امتحان", short: "امتحان" },
	{ key: "share", label: "آماده‌سازی برای ارسال", short: "ارسال" },
];

export const isStep = (v: unknown): v is Exclude<BuilderStep, "choose"> => v === "personalize" || v === "test" || v === "share";

/** The three kinds offered first; the rest under «انواع دیگر مرحله». (A reveal stays where a template
 * put it: it is edited, never offered as new.) */
export const QUICK_TYPES: StageType[] = ["question", "choice", "media"];
export const MORE_TYPES: StageType[] = ["puzzle", "qr", "location", "staff", "reward"];

export const TYPE_HELP: Record<StageType, string> = {
	question: "یک سؤال که جوابش را می‌نویسد؛ مثلاً اسم جایی که اولین بار همو دیدید.",
	choice: "چند گزینه؛ یکی درست است.",
	media: "یک پیام یا عکس؛ می‌خواند و «ادامه» را می‌زند.",
	puzzle: "یک معما که باید حلش کند (رد شدن ندارد).",
	qr: "در یک محل، QR را اسکن می‌کند.",
	location: "باید با گوشی‌اش به یک محل برود.",
	staff: "در یک محل، کارکنان کدی به او می‌گویند.",
	reward: "یک هدیه یا کد تخفیف نشان داده می‌شود.",
	reveal: "یک گزینه را انتخاب می‌کند و جواب تو باز می‌شود.",
};

/** What kind of experience a personal template is (for its card). */
export const TEMPLATE_KIND: Record<string, "gift" | "puzzle"> = {
	first_meeting: "gift",
	maybe_you_dont_know: "gift",
	birthday: "puzzle",
	second_witness: "puzzle",
};
export const KIND_LABEL = { gift: "هدیهٔ تعاملی", puzzle: "چالش معمایی" } as const;

/** Where a problem is fixed: a field of the story, a stage's field, or an extra section. */
export type Spot =
	| { kind: "field"; id: string }
	| { kind: "stage"; stage: string; id: string }
	| { kind: "section"; section: Section; id?: string };
export type Section = "board" | "schedule" | "audience" | "rewards";

export const fieldId = (path: string) => `gmf-${path.replace(/\./g, "-")}`;

export function spotOf(path: string, d: Definition): Spot {
	const m = path.match(/^stages\.(\d+)\.?(.*)$/);
	if (m) {
		const s = d.stages[Number(m[1])];
		const field = m[2].startsWith("place.") ? m[2] : m[2].split(".")[0] || "text";
		return s ? { kind: "stage", stage: s.id, id: fieldId(`stages.${m[1]}.${field}`) } : { kind: "field", id: fieldId("stages") };
	}
	if (/^leaderboard\./.test(path)) return { kind: "section", section: "board" };
	if (/^(starts_at|ends_at|availability\.|capacity)/.test(path)) return { kind: "section", section: "schedule" };
	if (/^audience\./.test(path)) return { kind: "section", section: "audience", id: fieldId(path) };
	if (/^(budget_points|finish_points|hint_penalty)$/.test(path)) return { kind: "section", section: "rewards", id: fieldId(path) };
	if (path === "images") return { kind: "field", id: fieldId("stages") };
	return { kind: "field", id: fieldId(path) };
}

/** A problem's place in words: «مرحلهٔ ۲ · پاسخ درست». */
const FIELD_WORDS: Record<string, string> = {
	title: "عنوان",
	story: "متن شروع",
	summary: "خلاصهٔ دعوت",
	completion_message: "پیام پایان",
	stages: "مرحله‌ها",
	images: "تصویرها",
	skip_after_hint: "رد شدن بعد از راهنما",
	text: "متن",
	question: "سؤال",
	answers: "جواب درست",
	options: "گزینه‌ها",
	hints: "راهنمایی",
	coupon: "کد هدیه",
	staff_code: "کد کارکنان",
	lat: "محل روی نقشه",
	lng: "محل روی نقشه",
	"place.name": "نام محل",
	"place.address": "نشانی محل",
	"place.about": "معرفی محل",
	"place.offer": "پیشنهاد محل",
	id: "شناسهٔ مرحله",
};
const SECTION_WORDS: Record<Section, string> = { board: "رقابت و جدول", schedule: "زمان‌بندی", audience: "مخاطب", rewards: "جایزه و بودجه" };

export function placeOf(path: string, d: Definition, fa: (n: number) => string): string {
	const m = path.match(/^stages\.(\d+)\.?(.*)$/);
	if (m) {
		const field = FIELD_WORDS[m[2]] ?? FIELD_WORDS[m[2].split(".")[0]] ?? "";
		return `مرحلهٔ ${fa(Number(m[1]) + 1)}${field ? ` · ${field}` : ""}`;
	}
	const spot = spotOf(path, d);
	if (spot.kind === "section") return SECTION_WORDS[spot.section];
	return FIELD_WORDS[path] ?? "بازی";
}

/** Each problem once, in the order the player meets them: the story, the stages, the ending, the rest. */
export function orderedProblems(problems: Record<string, string>): [string, string][] {
	const rank = (k: string) => {
		if (k === "title") return [0, 0];
		if (k === "story" || k === "summary") return [1, 0];
		const m = k.match(/^stages\.(\d+)/);
		if (m || k === "stages" || k === "images") return [2, m ? Number(m[1]) : -1];
		if (k === "completion_message") return [3, 0];
		return [4, 0];
	};
	return Object.entries(problems).sort(([a], [b]) => {
		const [x1, x2] = rank(a);
		const [y1, y2] = rank(b);
		return x1 - y1 || x2 - y2 || a.localeCompare(b);
	});
}

/** The stage's question or text in one short line (its card when closed). */
export function stageLine(s: Stage): string {
	const t = (s.question || s.text || "").replace(/\s+/g, " ").trim();
	return t.length > 70 ? `${t.slice(0, 68)}…` : t;
}

/** A new stage for a personal game: no coins (a gift wins nothing unless the creator asks). */
export function personalStage(stage: Stage): Stage {
	return { ...stage, points: 0, title: "" };
}

/** The creator's own answer to show in testing («نشان دادن جواب»). */
export function answerOf(s: Stage): string {
	if (s.type === "staff") return s.staff_code;
	if (s.type === "choice") return s.answers[0] ?? "";
	if (s.type === "question" || s.type === "puzzle") return s.answers[0] ?? "";
	return "";
}
