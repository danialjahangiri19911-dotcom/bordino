import { fa } from "../format";
import { call } from "@/api/games/request";
import type { ResponseApiData } from "@/libs/http/interfaces";
import useQuery from "@/libs/http/query";
import { withRequestId } from "@/libs/http/requestId";

/** Game Master (creator mode): the server's /api/v1/gm/… */
const GM = "gm/";

export type AppMode = "player" | "creator";
export type Intent = "personal" | "business" | "pro";
export type Category = "business" | "personal" | "pro";
export type GameStatus =
	| "draft"
	| "submitted"
	| "changes_requested"
	| "approved"
	| "rejected"
	| "scheduled"
	| "published"
	| "paused"
	| "expired"
	| "archived";
export type StageType = "question" | "puzzle" | "choice" | "qr" | "location" | "staff" | "media" | "reward" | "reveal";

export interface GmProfile {
	/** Game Master is open to this account (Bordino opens it gradually). */
	available: boolean;
	exists: boolean;
	onboarded: boolean;
	preferred_mode: AppMode;
	intent: Intent | "";
	business_name: string;
	business_phone: string;
	blocked: boolean;
	terms_version: string;
}

export interface Place {
	name: string;
	address: string;
	about: string;
	offer: string;
	url: string;
}

export interface Stage {
	id: string;
	type: StageType;
	title: string;
	text: string;
	image: string | null;
	question: string;
	answers: string[];
	answer_type: "text" | "number";
	options: string[];
	lat: number | null;
	lng: number | null;
	radius_m: number;
	check_location: boolean;
	/** A QR stage shown on a screen at the place, changing every 30 s (a photo of it stops working). */
	qr_rotating?: boolean;
	staff_code: string;
	place: Place;
	hints: string[];
	points: number;
	time_limit_s: number | null;
	coupon: string;
	/** «reveal» (2026-12-05): what opens once an option is picked — the same note, or each option's own. */
	reveal?: Reveal | null;
	/** The words of the button after this stage. */
	continue?: string;
}

export interface Reveal {
	mode: "same" | "each";
	head: string;
	text: string;
	items: { head: string; text: string }[];
	/** Options whose pick is not echoed back (e.g. «یادم نیست، تو بگو!»). */
	quiet: number[];
}

/** How the player's page shows the game: envelopes, its start button's words, «منم یکی بسازم»'s template. */
export interface Presentation {
	kind: "" | "envelopes";
	start: string;
	remix: string;
}

/** «اولین دیدار، از اون طرف میز»: the creator's choices (the server builds the stages from them). */
export interface FirstMeetingChoices {
	feeling: string;
	feeling_note: string;
	memory: string;
	memory_note: string;
	invites: Record<string, { on: boolean; text: string }>;
	secret: string;
	birthday_note: string;
	/** the recipient's name, from «برای کیه؟» (the opening says it) */
	to?: string;
}

export interface FirstMeetingCatalog {
	feelings: { key: string; label: string; note: string }[];
	memories: { key: string; label: string; note: string }[];
	invites: { key: string; label: string; text: string }[];
	prompts: { feeling: string; memory: string; invites: string; secret: string; one_invite: string; many_invites: string };
	defaults: FirstMeetingChoices;
}

export interface Definition {
	schema: number;
	title: string;
	summary: string;
	story: string;
	area: string;
	duration_minutes: number | null;
	presenter: string;
	cover: string | null;
	access: "public" | "private";
	audience: { age_min: number | null; age_max: number | null; gender: "" | "M" | "F" };
	starts_at: string | null;
	ends_at: string | null;
	capacity: number | null;
	finish_points: number;
	hint_penalty: number;
	budget_points: number;
	completion_message: string;
	availability: Availability;
	leaderboard: BoardConfig;
	stages: Stage[];
	presentation?: Presentation;
	first_meeting?: FirstMeetingChoices;
	/** (2026-12-11) a personal game with nothing to win: its player may skip a question or choice
	 * stage once they have opened a hint (never a puzzle). */
	skip_after_hint?: boolean;
}

/** When the game stops taking players, and what those already playing may still do. */
export interface Availability {
	expiry: "none" | "date" | "duration";
	duration_value: number | null;
	duration_unit: "days" | "months";
	after: "strict" | "finish";
	grace_hours: number;
}

export type BoardPreset = "none" | "progress" | "score" | "speed" | "participation" | "team";
export type BoardMetric = "stages" | "progress" | "score" | "duration" | "team";
export type BoardShow = "rank" | "name" | "avatar" | "stages" | "percent" | "bar" | "score" | "time" | "participants" | "finishers";
export interface BoardConfig {
	preset: BoardPreset;
	customized?: boolean;
	rank_by?: BoardMetric[];
	only_finishers?: boolean;
	visibility?: "players" | "finishers" | "creator";
	after?: "keep" | "top10" | "hide" | "participants" | "creator";
	period?: "lifetime" | "daily" | "weekly" | "monthly" | "range";
	attempts?: "first";
	top?: 3 | 10 | 20 | 50;
	full?: boolean;
	highlight_me?: boolean;
	show?: Record<BoardShow, boolean>;
}

export interface GmOptions {
	leaderboard: {
		presets: Record<Exclude<BoardPreset, "none" | "team">, BoardConfig & { name: string }>;
		metrics: Record<string, string>;
		unsupported_metrics: Record<string, string>;
		periods: string[];
		future_periods: string[];
		tops: number[];
		teams: boolean;
		categories: Record<Category, boolean>;
	};
	availability: { max_days: Record<Category, number>; max_grace_hours: number; zone: string };
}

export interface BoardRow {
	position: number;
	name: string;
	avatar: string | null;
	is_me: boolean;
	stages: number;
	total: number;
	percent: number;
	score: number;
	seconds: number | null;
	completed: boolean;
}

export interface Board {
	enabled: boolean;
	visible: boolean;
	reason: string;
	title?: string;
	totals: { players: number; finishers: number; stages: number };
	config: { preset: BoardPreset; name?: string; rules?: string; show?: Record<BoardShow, boolean>; highlight_me?: boolean; top?: number; full?: boolean; only_finishers?: boolean };
	rows?: BoardRow[];
	me?: BoardRow | null;
	my_progress?: { stages: number; completed: boolean } | null;
	show_identity?: boolean;
	count?: number;
	offset?: number;
	more?: boolean;
	final?: boolean;
	finalized_at?: string;
}

export interface VersionInfo {
	id: string;
	number: number;
	status: "submitted" | "changes_requested" | "approved" | "rejected" | "published" | "superseded";
	submitted_at: string;
	reviewed_at: string | null;
	review_note: string;
	fee_toman: number;
	fee_paid: boolean;
	/** What publishing this version reserves (its own budget; the draft may differ). */
	budget_points?: number;
	published_at: string | null;
	/** (waiting for review) when it is confirmed by itself, if it is (2026-12-05) */
	auto_approve_at?: string | null;
}

export interface GameSummary {
	id: string;
	title: string;
	category: Category;
	template: string;
	status: GameStatus;
	paused_by_admin: boolean;
	/** (2026-12-06) Bordino allowed this game for everyone («گیمنت»); else private, by its invitation. */
	public_allowed?: boolean;
	draft_saved_at: string | null;
	create_time: string;
	stages: number;
	latest_version: VersionInfo | null;
	live_version: VersionInfo | null;
	/** The live game's player page (/pwa/earn/mystery/<id>). */
	mystery_id: string | null;
	edition: number;
	leaderboard: BoardPreset;
	expires_at: string | null;
	grace_ends_at: string | null;
	days_left: number | null;
	players: number;
	active: number;
	finished: number;
	board_final: boolean;
}

export interface GameFull extends GameSummary {
	draft: Definition;
	/** What still stops a submission: {path: message}. */
	problems: Record<string, string>;
	max_run_points: number;
	budget?: { reserved: number; spent: number; released: number; left: number };
	invite_url?: string;
	ai?: AiState | null;
	/** What publishing the approved version does: the first edition, the same edition goes on (or a
	 * new one if chosen), or only a new edition (the last one is over for good). */
	next_publish: "first" | "continue" | "new_only";
}

export interface Template {
	id: string;
	category: Category;
	name: string;
	summary: string;
	icon: string;
	stages: number;
	/** «نمونه رو بازی کن»: a sample to play as it is (nothing is created). */
	sample?: boolean;
	/** A focused editor of its own (the template's key), else the usual one. */
	editor?: string;
	/** «برای کیه؟» (2026-12-12): the questions that write this template for one person. */
	form?: QuickField[] | null;
	/** «متن‌ها رو هوش مصنوعی بنویسه» can be offered now (the writer answers; apps/gamemaster/ai_writer.py). */
	ai?: boolean;
}

/** The AI writing of a game's texts: in the background, after the game was made (ai_writer.py). */
export interface AiState {
	state: "writing" | "done" | "failed";
	/** (failed) unavailable | limit | busy | refused | writer | edited | checks | nothing | timeout | gone */
	reason?: string;
	kept?: number;
	total?: number;
	/** «یه نسخهٔ دیگه بنویس» is possible now. */
	again: boolean;
}

/** One question of «برای کیه؟» (apps/gamemaster/quick.py). */
export interface QuickField {
	id: string;
	kind: "text" | "note" | "choice" | "multi";
	label: string;
	required: boolean;
	hint: string;
	placeholder: string;
	max: number;
	options?: { value: string; label: string }[];
	default?: string;
}
export type QuickAnswers = Record<string, string | string[]>;

export interface Analytics {
	/** Joined, solved at least one stage, moved in the last 7 days, finished: never one for another. */
	enrolled: number;
	started_playing: number;
	active: number;
	completed_players: number;
	completion_rate: number;
	average_progress: number;
	stage_completions: number;
	verified_visits: number;
	reward_claims: number;
	edition: number;
	drop_off: number[];
	leaderboard: BoardPreset;
	started: number;
	completed: number;
	days: string[];
	stages: { order: number; place: string; proof: string; verified_visit: boolean; qr_printed?: boolean; total: number; week: number; hints: number; daily: number[] }[];
	budget: { reserved: number; spent: number; released: number; left: number };
}

export const useGmProfile = () => useQuery<ResponseApiData<{ profile: GmProfile }>>({ url: `${GM}profile/`, headers: true });
export const saveProfile = (data: Partial<GmProfile> & { accept_terms?: boolean }) => call<{ profile: GmProfile }>("patch", `${GM}profile/`, data);

export const useTemplates = () => useQuery<ResponseApiData<{ templates: Template[] }>>({ url: `${GM}templates/`, headers: true });
export const useMyGames = () => useQuery<ResponseApiData<{ games: GameSummary[]; counts: Record<string, number> }>>({ url: `${GM}games/`, headers: true });
export const useDashboard = () =>
	useQuery<ResponseApiData<{ by_status: Record<string, number>; players: number; completed: number }>>({ url: `${GM}dashboard/`, headers: true });
export const useGame = (id: string, refetchInterval?: number | false) =>
	useQuery<ResponseApiData<{ game: GameFull }>>({ url: `${GM}games/${id}/`, headers: true, refetchInterval });
export const useAnalytics = (id: string) => useQuery<ResponseApiData<{ analytics: Analytics | null }>>({ url: `${GM}games/${id}/analytics/`, headers: true });
export const useGmOptions = () => useQuery<ResponseApiData<GmOptions>>({ url: `${GM}options/`, headers: true });
export const useGameBoard = (id: string, enabled = true) => useQuery<ResponseApiData<{ board: Board | null }>>({ url: `${GM}games/${id}/leaderboard/`, headers: true, enabled });
export const useQrCodes = (id: string, enabled = true) =>
	useQuery<ResponseApiData<{ qr: { order: number; place: string; url: string; venue_url?: string; svg: string }[] }>>({ url: `${GM}games/${id}/qr/`, headers: true, enabled });

/** The game's link to share and its QR: a private game's invite (there from the first draft, it
 * works once published) or a public game's page (once published). */
export interface ShareInfo {
	kind: "invite" | "public";
	url: string;
	active: boolean;
	svg: string;
}
export const useShare = (id: string) => useQuery<ResponseApiData<ShareInfo>>({ url: `${GM}games/${id}/share/`, headers: true });

export const useTemplateSample = (key: string) =>
	useQuery<ResponseApiData<{ template: string; definition: Definition; catalog?: FirstMeetingCatalog }>>({ url: `${GM}templates/${key}/sample/`, headers: true, retry: false }); // (a template without a sample says so at once)
/** «از نگاه بازیکن ببین»: the «اولین دیدار» game from these choices (nothing is saved). */
export const buildFirstMeeting = (choices: FirstMeetingChoices, title: string) =>
	call<{ definition: Definition; problems: Record<string, string> }>("post", `${GM}templates/first_meeting/build/`, { choices, title });
export const createGame = (category: Category, template: string | null) => call<{ game: GameFull }>("post", `${GM}games/`, { category, template });
/** «برای کیه؟»: the game already written for that person from the answers (and up to three photos). */
export const createQuickGame = (template: string, about: QuickAnswers, photos: string[], ai = false) =>
	call<{ game: GameFull }>("post", `${GM}games/`, { category: "personal", template, about, photos, ai });
export const saveDraft = (id: string, draft: Definition) => call<{ game: GameFull }>("patch", `${GM}games/${id}/`, { draft });
export type GameAction = "submit" | "publish" | "pause" | "resume" | "archive" | "duplicate" | "ai-write";
export const gameAction = (id: string, action: GameAction, data: { new_edition?: boolean } = {}) =>
	call<{ game: GameFull | null }>("post", `${GM}games/${id}/${action}/`, data);
export const previewStage = (id: string, data: { stage: string; answer?: string; code?: string; lat?: number; lng?: number; accuracy?: number; simulate_location?: boolean }) =>
	call<{ ok: boolean; message: string; points: number; coupon: string }>("post", `${GM}games/${id}/preview/`, data);

export function uploadImage(file: Blob) {
	const form = new FormData();
	form.append("image", file, "image.jpg");
	return call<{ name: string; url: string }>("post", `${GM}uploads/`, form);
}

/** The server's field problems of a failed call (submit), when it sent them. */
export function fieldsOf(error: unknown): Record<string, string> {
	const data = (error as { response?: { data?: { errors?: { fields?: Record<string, string> } } } })?.response?.data;
	return data?.errors?.fields ?? {};
}

export const STATUS_LABEL: Record<GameStatus, string> = {
	draft: "پیش‌نویس",
	submitted: "در انتظار بررسی",
	changes_requested: "نیاز به اصلاح",
	approved: "تأییدشده",
	rejected: "ردشده",
	scheduled: "زمان‌بندی‌شده",
	published: "منتشرشده",
	paused: "متوقف",
	expired: "به پایان رسیده",
	archived: "بایگانی",
};

export const CATEGORY_LABEL: Record<Category, string> = { business: "کسب‌وکار", personal: "شخصی", pro: "حرفه‌ای" };

export const STAGE_LABEL: Record<StageType, string> = {
	question: "پرسش",
	puzzle: "معما",
	choice: "چندگزینه‌ای",
	qr: "اسکن QR محل",
	location: "موقعیت گوشی",
	staff: "کد کارکنان",
	media: "متن یا تصویر",
	reward: "جایزه / کد تخفیف",
	reveal: "انتخاب و دیدن جواب من",
};

export const STAGE_ICON: Record<StageType, string> = {
	question: "circle-help",
	puzzle: "puzzle",
	choice: "list",
	qr: "qr-code",
	location: "map-pin",
	staff: "users",
	media: "image",
	reward: "gift",
	reveal: "heart",
};

export function newStage(type: StageType, n: number): Stage {
	return {
		id: `s${Date.now().toString(36)}${n}`,
		type,
		title: `مرحلهٔ ${fa(n)}`,
		text: "",
		image: null,
		question: "",
		answers: [],
		answer_type: "text",
		options: type === "choice" ? ["", ""] : [],
		lat: null,
		lng: null,
		radius_m: 100,
		check_location: false,
		staff_code: "",
		place: { name: "", address: "", about: "", offer: "", url: "" },
		hints: [],
		points: type === "media" || type === "reward" ? 0 : 10,
		time_limit_s: null,
		coupon: "",
	};
}

/** The most one player can win: every stage's points and the finish bonus. */
export const maxRun = (d: Definition) => d.stages.reduce((n, s) => n + (s.points || 0), 0) + (d.finish_points || 0);

/** The approved version's publication fee: where to pay it (Zibal, or the sandbox page). */
export const payFee = (id: string) => call<{ payment_url: string; track_id: string; amount_toman: number; mode: string }>("post", `${GM}games/${id}/pay/`, {});
/** Back from the gateway: confirms the payment once. */
export const verifyPayment = (trackId: string, success: boolean) =>
	call<{ status: "paid" | "failed" | "pending"; game_id: string; ref_number: string; amount_toman: number; mode: string }>("post", `${GM}payments/verify/`, { trackId, success: success ? "1" : "0" });


// ── a private game's SMS invitation and its players' answers (2026-12-05) ──

/** The invitation SMS as it will go out (the fixed message with the address and the game code). */
export interface SmsInviteInfo {
	available: boolean;
	configured: boolean;
	message: string;
	code: string;
	join_url: string;
}
export const useSmsInvite = (id: string, enabled = true) =>
	useQuery<ResponseApiData<SmsInviteInfo>>({ url: `${GM}games/${id}/sms-invite/`, headers: true, enabled });
/** One send per request (kept until answered: a double tap or a retry is the same send). */
export const sendSmsInvite = (id: string, phone: string) =>
	withRequestId(`gm-sms:${id}:${phone}`, (request_id) =>
		call<{ status: "accepted"; phone_tail: string; provider_status: string }>("post", `${GM}games/${id}/sms-invite/`, { phone, request_id }),
	);

export interface PlayerAnswer {
	stage: number;
	title: string;
	question: string;
	/** What the player typed or picked (null: a playthrough from before answers were kept). */
	answer: string | null;
	at: string;
}
export interface Playthrough {
	id: string;
	player: string;
	started_at: string;
	last_at: string;
	status: "playing" | "finished";
	edition: number;
	answers: PlayerAnswer[];
	invitation_reply: PlayerAnswer | null;
}
export const useResponses = (id: string, enabled = true) =>
	useQuery<ResponseApiData<{ private: boolean; runs: Playthrough[] }>>({ url: `${GM}games/${id}/responses/`, headers: true, enabled });
