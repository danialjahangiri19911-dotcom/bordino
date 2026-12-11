import type { Board } from "../gm/api";
import { MISSIONS, type MissionReward } from "./api";
import { call } from "@/api/games/request";
import type { ResponseApiData } from "@/libs/http/interfaces";
import useQuery from "@/libs/http/query";

/** «معمای شهری»: a chain of clues, each solved at a real place (a café, a shop, a landmark). */
export type MysteryState = "available" | "in_progress" | "done" | "upcoming" | "expired" | "full" | "inactive" | "empty";
export type MysteryProof = "qr" | "gps" | "answer" | "staff" | "choice" | "info" | "reveal";

/** What a «reveal» step showed once opened (2026-12-05): the player's pick (echoed back or not) and
 * the creator's head line and note for it. */
export interface MysteryReveal {
	choice: string;
	echo: boolean;
	head: string;
	text: string;
}

export interface MysteryCard {
	id: string;
	title: string;
	summary: string;
	cover: string | null;
	area: string;
	duration_minutes: number | null;
	/** How many steps, and how many of them this player has solved. */
	steps: number;
	done: number;
	/** Every step's points and the finish bonus. */
	points: number;
	finish_points: number;
	starts_at: string | null;
	ends_at: string | null;
	order: number;
	state: MysteryState;
	/** A creator's game (Game Master), and who presents it (servers before 2026-11-08: absent). */
	creator?: boolean;
	/** A private creator's game (its invitation only): in «دریافت سکه» for its players, never in «گیمنت». */
	private?: boolean;
	presenter?: string;
	/** It has a leaderboard (servers before the leaderboards: absent). */
	has_leaderboard?: boolean;
}

/** The place of a solved step: what the mystery introduces. */
export interface MysteryPlace {
	name: string;
	logo: string | null;
	address: string;
	about: string;
	offer: string;
	url: string;
	map: string;
	/** A stage at no real place (a question): no address or map. */
	is_place?: boolean;
	/** A coupon or gift code the stage gives once solved. */
	coupon?: string;
}

/** One help level: a hint line, the place itself, or (an answer step's last) the answer. */
export type MysteryHint =
	| { kind: "text"; text: string }
	| { kind: "place"; name: string; address: string; map: string }
	| { kind: "answer"; answer: string };

export type MysteryStep =
	| {
			id: string;
			number: number;
			points: number;
			state: "done";
			clue: string;
			place: MysteryPlace;
			visited_at: string;
			proof?: MysteryProof;
			continue_label?: string;
			/** A private creator game: this step's answer was kept for its creator. */
			answered?: boolean;
			/** Passed without solving, after a hint (a personal game that allows it, 2026-12-11). */
			skipped?: boolean;
			/** A «reveal» step: its question, options and what the player's pick opened. */
			question?: string;
			options?: string[];
			reveal?: MysteryReveal;
	  }
	| {
			id: string;
			number: number;
			points: number;
			state: "current";
			clue: string;
			clue_image: string | null;
			/** The help levels opened so far, and the next one (null: none left) and its cost. */
			hints: MysteryHint[];
			hints_total: number;
			next_hint: MysteryHint["kind"] | null;
			next_hint_cost: number;
			/** What the step pays now (less the help opened). */
			points_now: number;
			/** «پاسخ در محل»: a number gets the number keypad. */
			answer_type: "text" | "number";
			/** «انتخاب گزینهٔ درست»: the options (the right one stays on the server). */
			options?: string[];
			/** A time limit (seconds) and what is left of it: solved later, the stage pays nothing. */
			time_limit_s?: number | null;
			time_left_s?: number | null;
			proof: MysteryProof;
			/** «پاسخ در محل»: what to find out there. */
			question: string;
			/** The phone's location is checked too (a GPS step, or an answer / staff code with it). */
			check_location: boolean;
			radius_m: number;
			/** The words of the button after this step (envelopes). */
			continue_label?: string;
			/** It asks for an answer (typed or picked) — not just reading or opening. */
			asks_answer?: boolean;
			/** A choice where every option goes on (a reply, banter): nothing is right or wrong. */
			any_option?: boolean;
			/** (2026-12-11) this stage may be skipped once a hint is open; can_skip: one is open now. */
			skip_after_hint?: boolean;
			can_skip?: boolean;
	  }
	| { id: string; number: number; points: number; state: "locked" };

export interface MysteryDetail extends MysteryCard {
	story: string;
	/** {kind: "envelopes"}: shown as envelopes, one at a time (Game Master «اولین دیدار»). */
	presentation?: { kind?: string; start?: string; remix?: string };
	/** A private creator game: what the player submits is shown to its creator. */
	answers_shared?: boolean;
	/** The creator's message once the game is finished. */
	completion_message?: string;
	run: {
		status: "active" | "completed";
		started_at: string;
		completed_at: string | null;
		points_earned: number;
		/** Seconds before another answer may be tried (after several wrong ones). */
		locked_in: number;
	} | null;
	step_list: MysteryStep[];
	/** The leaderboard: its rules (shown before joining) and whether this player may see it now. */
	leaderboard?: { enabled: false } | { enabled: true; visible: boolean; reason: string; name: string; rules: string; show_identity: boolean };
	/** Ended for newcomers, those playing may finish until then. */
	grace_ends_at?: string | null;
	in_grace?: boolean;
}

export interface CheckinReward {
	rewarded: boolean;
	already_rewarded: boolean;
	points: number;
	bonus: number;
	finished: boolean;
	points_balance: number | null;
	mystery: MysteryDetail;
}

/** A QR scan's answer when the QR is a mystery step's. */
export type MysteryQrReward = MissionReward & { mystery?: { id: string; finished: boolean; bonus: number } };

const MYSTERIES = `${MISSIONS}mysteries/`;

export function useMystery(id: string) {
	return useQuery<ResponseApiData<{ mystery: MysteryDetail }>>({ url: `${MYSTERIES}${id}/`, headers: true });
}

/** A private game's code (from an SMS invitation): joins it (or reopens it). */
export const joinByCode = (code: string) => call<{ mystery: MysteryDetail }>("post", `${MYSTERIES}code/`, { code });

/** «جواب‌هایی که ثبت می‌کنی…»: said before the first answer the creator will see. */
export const SHARED_ANSWERS_NOTE = "جواب‌هایی که ثبت می‌کنی برای سازندهٔ همین بازی نمایش داده می‌شن.";
export function sharesNextAnswer(m: MysteryDetail, step: MysteryStep | undefined): boolean {
	if (!m.answers_shared || !step || step.state !== "current" || !step.asks_answer) return false;
	return !m.step_list.some((s) => s.state === "done" && s.answered);
}

/** A private game's invite: joins it (or reopens it). */
export const joinByInvite = (token: string) => call<{ mystery: MysteryDetail }>("post", `${MYSTERIES}invite/${encodeURIComponent(token)}/`, {});

export function useMysteryBoard(id: string, limit = 20) {
	return useQuery<ResponseApiData<{ board: Board }>>({ url: `${MYSTERIES}${id}/leaderboard/?limit=${limit}`, headers: true });
}
export const moreOfBoard = (id: string, offset: number, limit = 20) => call<{ board: Board }>("get", `${MYSTERIES}${id}/leaderboard/?offset=${offset}&limit=${limit}`);
export const showMyName = (id: string, show: boolean) => call<{ show_identity: boolean }>("post", `${MYSTERIES}${id}/leaderboard/identity/`, { show });

export const startMystery = (id: string) => call<{ mystery: MysteryDetail }>("post", `${MYSTERIES}${id}/start/`, {});

/** Opens the current step's next help level (its points go down). */
export const revealHint = (id: string, stepId: string) =>
	call<{ mystery: MysteryDetail }>("post", `${MYSTERIES}${id}/steps/${stepId}/hint/`, {});

/** Passes the current stage without its answer (no points), once a hint is open — only where the game allows it. */
export const skipStep = (id: string, stepId: string) =>
	call<{ mystery: MysteryDetail }>("post", `${MYSTERIES}${id}/steps/${stepId}/skip/`, {});

/** A private game's invitation as its link shows it, signed in or not (2026-12-11): never its stages. */
export interface InviteAbout {
	state: "open" | "not_published" | "upcoming" | "expired" | "full" | "paused" | "archived" | "empty" | "invalid";
	title?: string;
	summary?: string;
	/** Who sends it: the creator's presenter name, or their first name. */
	from?: string;
	cover?: string | null;
	steps?: number;
	duration_minutes?: number | null;
	starts_at?: string | null;
	ends_at?: string | null;
	/** What the phone will be asked for: its location, its camera (a QR), going to a place. */
	needs?: ("location" | "camera" | "place")[];
	coins?: boolean;
	/** (signed in) already playing it. */
	playing?: boolean;
}
export function useInviteAbout(token: string) {
	return useQuery<ResponseApiData<{ invite: InviteAbout }>>({ url: `${MYSTERIES}invite/${encodeURIComponent(token)}/about/`, headers: true, retry: false });
}

export interface Proof {
	answer?: string;
	code?: string;
	lat?: number;
	lng?: number;
	accuracy?: number;
}

export const checkinMystery = (id: string, stepId: string, proof: Proof) =>
	call<CheckinReward>("post", `${MYSTERIES}${id}/steps/${stepId}/checkin/`, proof);

export class LocationError extends Error {}

/** The phone's position, as precise as it gets in a few seconds (GPS on). */
export function currentPosition(): Promise<{ lat: number; lng: number; accuracy: number }> {
	return new Promise((resolve, reject) => {
		if (typeof navigator === "undefined" || !navigator.geolocation) {
			reject(new LocationError("این گوشی یا مرورگر موقعیت مکانی نمی‌دهد."));
			return;
		}
		navigator.geolocation.getCurrentPosition(
			(p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy }),
			(e) =>
				reject(
					new LocationError(
						e.code === e.PERMISSION_DENIED
							? "اجازهٔ موقعیت مکانی داده نشد؛ از تنظیمات گوشی یا مرورگر اجازه بده و دوباره بزن."
							: e.code === e.TIMEOUT
								? "موقعیت به‌موقع پیدا نشد؛ GPS را روشن کن، در فضای باز بایست و دوباره بزن."
								: "موقعیت پیدا نشد؛ GPS را روشن کن و دوباره بزن.",
					),
				),
			{ enableHighAccuracy: true, timeout: 20_000, maximumAge: 5_000 },
		);
	});
}

/** The code in a scanned QR: the step's address (…/pwa/earn/qr/<code>) or the bare code. */
export function codeFromScan(text: string): string | null {
	const value = text.trim();
	const match = value.match(/\/pwa\/earn\/qr\/([^/?#\s]+)/);
	if (match) {
		try {
			return decodeURIComponent(match[1]);
		} catch {
			return null;
		}
	}
	return /^[\w~-]{8,120}$/.test(value) ? value : null;
}

/**
 * Inside an Android app older than 1.4, which cannot pass on location or camera requests (it lacks
 * those permissions): the player updates the app for «من اینجام» and the in-app QR scan.
 */
export function appTooOld(): boolean {
	if (typeof navigator === "undefined") return false;
	const found = navigator.userAgent.match(/BordinoApp\/(\d+)(?:\.(\d+))?/);
	if (!found) return false;
	const [major, minor] = [Number(found[1]), Number(found[2] ?? 0)];
	return major < 1 || (major === 1 && minor < 4);
}
