import { call } from "@/api/games/request";
import type { ResponseApiData } from "@/libs/http/interfaces";
import useQuery from "@/libs/http/query";

/** «کارت پستال» (2026-12-12): the server's /api/v1/gm/cards/… (apps/gamemaster/cards.py). */
const CARDS = "gm/cards/";

export type Look = "neu" | "brutal" | "neon";

export interface Purpose {
	id: string;
	label: string;
	emoji: string;
}
export interface CardTemplate {
	id: string;
	name: string;
	emoji: string;
	about: string;
	purposes: string[];
	voice: "optional" | "required";
	/** a card type of its own (bd/gm/cards/kinds) instead of an opening + the shared scenes (2026-12-13) */
	kind?: "voicenote" | "wheel" | "story" | "scrapbook";
	photos_min?: number;
	photos_max?: number;
	/** how long each photo's words may be (a caption, or the note «on the back») */
	note_max?: number;
	/** each photo has a «when» (free words: «پاییز ۱۴۰۲») */
	dates?: boolean;
}

/** A template's photo rules, with what its photo words are called. */
export function photoRules(t: CardTemplate | undefined, fallbackMax = 6) {
	const words: Record<string, { label: string; placeholder: string }> = {
		wheel: { label: "پشت عکس", placeholder: "یه جمله که پشت این عکس بنویسی…" },
		story: { label: "توضیح", placeholder: "اون روز چی شد؟" },
		scrapbook: { label: "دست‌خط زیرش", placeholder: "یه جملهٔ کوتاه زیر عکس" },
	};
	return {
		min: t?.photos_min ?? 0,
		max: t?.photos_max ?? fallbackMax,
		noteMax: t?.note_max ?? 40,
		dates: !!t?.dates,
		...(words[t?.kind ?? ""] ?? { label: "زیرنویس", placeholder: "" }),
	};
}
export type PhotoRules = ReturnType<typeof photoRules>;
export interface CardField {
	id: string;
	kind: "text" | "note" | "choice";
	label: string;
	required: boolean;
	max: number;
	placeholder?: string;
	hint?: string;
	default?: string;
	options?: { value: string; label: string }[];
	ai_only?: boolean;
}
export interface CardCatalog {
	purposes: Purpose[];
	templates: CardTemplate[];
	form: CardField[];
	ai: boolean;
	limits: { photos: number; voice_seconds: number; voice_bytes: number };
}

/** What the receiver sees (also the maker's preview). */
export interface CardView {
	template: string;
	purpose: string;
	look: Look;
	to: string;
	from: string;
	title: string;
	letter: string;
	/** the maker wrote the letter (no greeting line of ours above it) */
	own_letter?: boolean;
	sign_off: string;
	voice_label: string;
	photos: { name: string; url: string; caption: string; date?: string }[];
	voice: { url: string; seconds: number } | null;
}

export interface CardAi {
	state: "writing" | "done" | "failed";
	reason: string;
	kept?: number;
	total?: number;
	again: boolean;
}

export interface MyCard {
	id: string;
	template: string;
	purpose: string;
	about: Record<string, string>;
	look: Look;
	token: string;
	status: "active" | "archived";
	opens: number;
	first_opened_at: string | null;
	create_time: string;
	voice_id: string | null;
	card: CardView;
	ai: CardAi | null;
}

export type CardAbout = Record<string, string>;

export interface NewCard {
	template: string;
	purpose: string;
	about: CardAbout;
	photos: { name: string; caption: string; date?: string }[];
	voice: string | null;
	look: Look;
	ai: boolean;
}

export interface CardPatch {
	title?: string;
	letter?: string;
	sign_off?: string;
	voice_label?: string;
	photos?: { name: string; caption: string; date?: string }[];
	voice?: string | null;
	look?: Look;
}

export const useCardCatalog = () => useQuery<ResponseApiData<CardCatalog>>({ url: `${CARDS}catalog/`, headers: true });
export const useMyCards = () => useQuery<ResponseApiData<{ cards: MyCard[] }>>({ url: CARDS, headers: true });
export const useMyCard = (id: string, refetchInterval?: number | false) =>
	useQuery<ResponseApiData<{ card: MyCard }>>({ url: `${CARDS}${id}/`, headers: true, refetchInterval });
/** (fetched once: every fetch of a card by its link is an opening on the server) */
export const useOpenCard = (token: string) =>
	useQuery<ResponseApiData<{ card: CardView }>>({
		url: `${CARDS}open/${encodeURIComponent(token)}/`,
		headers: true,
		retry: false,
		staleTime: Infinity,
		refetchOnWindowFocus: false,
		refetchOnReconnect: false,
	});

export const createCard = (data: NewCard) => call<{ card: MyCard }>("post", CARDS, data);
export const updateCard = (id: string, data: CardPatch) => call<{ card: MyCard }>("patch", `${CARDS}${id}/`, data);
export const closeCard = (id: string) => call<void>("delete", `${CARDS}${id}/`);
export const rewriteCard = (id: string) => call<{ card: MyCard }>("post", `${CARDS}${id}/ai-write/`, {});

export function uploadVoice(audio: Blob, seconds: number, filename: string) {
	const form = new FormData();
	form.append("audio", audio, filename);
	form.append("seconds", String(Math.round(seconds)));
	return call<{ id: string; url: string; seconds: number }>("post", `${CARDS}voice/`, form);
}

/** The public address of a card (what the maker sends). */
export const cardLink = (token: string) => `/pwa/card/${encodeURIComponent(token)}`;
