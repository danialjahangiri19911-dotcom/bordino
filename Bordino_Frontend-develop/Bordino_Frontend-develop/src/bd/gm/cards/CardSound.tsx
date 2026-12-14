"use client";

import { type ReactNode, createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";

import Icon from "../../Icon";
import type { CardView, SoundAt } from "./api";
import { reduced } from "./openings/kit";
import { setSoundOn, sfx, soundOn } from "./openings/sound";

/**
 * A card's own sounds (2026-12-14): the maker's music and voice, each at its place — «موقع باز کردن و
 * مراحل» (from the postman's «بازش کن», the music looping softly, a voice once) or «آخر کارت» (when the
 * card reaches its end). A voice played on the card itself turns the music down while it speaks. The
 * sound switch mutes it all. Cards made before this have no music and their voice at the end: unchanged.
 */

interface CardAudio {
	/** A voice is playing on the card: the music steps aside. */
	duck: (on: boolean) => void;
	/** The card reached its end. */
	end: () => void;
	mute: (m: boolean) => void;
	/** Where the voice plays (a voice heard at the start is not played again by itself). */
	voiceAt: SoundAt;
}
const NONE: CardAudio = { duck: () => undefined, end: () => undefined, mute: () => undefined, voiceAt: "end" };
const Ctx = createContext<CardAudio>(NONE);
export const useCardAudio = () => useContext(Ctx);

type Track = { url: string; loop: boolean; level: number };

/** Some phones (iPhone) ignore volume: there a duck pauses instead, and mute uses `muted`. */
function canSetVolume(a: HTMLAudioElement) {
	const was = a.volume;
	a.volume = 0.5;
	const ok = Math.abs(a.volume - 0.5) < 0.01;
	a.volume = was;
	return ok;
}

function useEngine(card: CardView) {
	const voiceAt: SoundAt = card.voice?.at ?? "end";
	const musicAt: SoundAt = card.music?.at ?? "steps";
	const steps = useMemo<Track | null>(() => {
		if (card.music && musicAt === "steps") return { url: card.music.url, loop: true, level: 0.55 };
		if (card.voice && voiceAt === "steps") return { url: card.voice.url, loop: false, level: 1 };
		return null;
	}, [card.music, card.voice, musicAt, voiceAt]);
	const ending = useMemo<Track | null>(() => (card.music && musicAt === "end" ? { url: card.music.url, loop: false, level: 0.9 } : null), [card.music, musicAt]);
	const els = useRef<{ steps: HTMLAudioElement | null; end: HTMLAudioElement | null }>({ steps: null, end: null });
	const state = useRef({ muted: false, ducked: false, ended: false, volume: true });
	const timers = useRef(new Map<HTMLAudioElement, number>());

	const ramp = useCallback((a: HTMLAudioElement, to: number, ms: number) => {
		window.clearInterval(timers.current.get(a));
		if (!state.current.volume) return;
		const from = a.volume;
		const t0 = performance.now();
		const id = window.setInterval(() => {
			const k = Math.min(1, (performance.now() - t0) / ms);
			a.volume = Math.max(0, Math.min(1, from + (to - from) * k));
			if (k >= 1) window.clearInterval(id);
		}, 40);
		timers.current.set(a, id);
	}, []);
	const make = useCallback(
		(t: Track) => {
			const a = new Audio(t.url);
			a.loop = t.loop;
			a.preload = "auto";
			state.current.volume = canSetVolume(a);
			a.muted = state.current.muted;
			if (state.current.volume) a.volume = 0;
			void a.play().catch(() => undefined);
			ramp(a, t.level, 1200);
			return a;
		},
		[ramp],
	);
	const start = useCallback(() => {
		state.current.muted = !soundOn();
		if (steps && !els.current.steps) els.current.steps = make(steps);
	}, [steps, make]);
	const api = useMemo<CardAudio>(
		() => ({
			voiceAt,
			duck: (on) => {
				const a = els.current.steps;
				state.current.ducked = on;
				if (!a || !steps?.loop) return;
				if (state.current.volume) ramp(a, on ? 0.1 : steps.level, 400);
				else if (on) a.pause();
				else void a.play().catch(() => undefined);
			},
			end: () => {
				if (!ending || state.current.ended) return;
				state.current.ended = true;
				els.current.end = make(ending);
			},
			mute: (m) => {
				state.current.muted = m;
				for (const a of [els.current.steps, els.current.end]) if (a) a.muted = m;
			},
		}),
		[voiceAt, steps, ending, make, ramp],
	);
	// gone from the screen (another app, the phone locked): the music waits
	useEffect(() => {
		const onHide = () => {
			const a = els.current.steps;
			if (!a || !steps?.loop) return;
			if (document.hidden) a.pause();
			else if (!state.current.ducked || state.current.volume) void a.play().catch(() => undefined);
		};
		document.addEventListener("visibilitychange", onHide);
		const all = timers.current;
		return () => {
			document.removeEventListener("visibilitychange", onHide);
			for (const id of all.values()) window.clearInterval(id);
			for (const a of [els.current.steps, els.current.end]) a?.pause();
		};
	}, [steps]);
	return { api, start };
}

/**
 * The card's doorstep (2026-12-14): a postman scoots in, rings his bell and holds out a parcel —
 * «سارا عزیز، یه بسته داری». «بازش کن» opens the card; that tap is also what lets the music start
 * (a browser plays sound only after a tap).
 */
export function WithPostman({ card, children }: { card: CardView; children: ReactNode }) {
	const [arrived, setArrived] = useState(false);
	const { api, start } = useEngine(card);
	if (arrived) return <Ctx.Provider value={api}>{children}</Ctx.Provider>;
	return (
		<Postman
			card={card}
			onOpen={() => {
				start();
				setArrived(true);
			}}
			onMute={api.mute}
		/>
	);
}

function Postman({ card, onOpen, onMute }: { card: CardView; onOpen: () => void; onMute: (m: boolean) => void }) {
	const [here, setHere] = useState(false);
	const [on, setOn] = useState(true);
	const button = useRef<HTMLButtonElement>(null);
	useEffect(() => setOn(soundOn()), []);
	useEffect(() => {
		const t = window.setTimeout(() => setHere(true), reduced() ? 0 : 1700);
		return () => window.clearTimeout(t);
	}, []);
	useEffect(() => {
		if (here) button.current?.focus({ preventScroll: true });
	}, [here]);
	const name = (card.to || "").trim();
	return (
		<div className={`gmc-player gmc-postman-page gmc-t-${card.template}`}>
			<div className="gmc-scene gmc-postman" data-here={here || undefined}>
				<h1 className="gmc-postman-title">
					{name ? `${name} عزیز، ` : ""}یه بسته داری <span aria-hidden="true">📦</span>
				</h1>
				{card.from ? <p className="gmc-postman-from">از طرف {card.from}</p> : null}
				<div className="gmc-postman-road" aria-hidden="true">
					<PostmanArt />
				</div>
				<button
					ref={button}
					type="button"
					className="bd-action gmc-postman-open"
					onClick={() => {
						if (soundOn()) sfx("bell");
						onOpen();
					}}
				>
					<Icon name="gift" /> بازش کن
				</button>
				<button
					type="button"
					className="bd-text-btn gmc-postman-sound"
					aria-pressed={on}
					onClick={() => {
						const next = !on;
						setOn(next);
						onMute(!next);
						setSoundOn(next);
					}}
				>
					<span aria-hidden="true">{on ? "🔊" : "🔇"}</span> {on ? "با صدا" : "بی‌صدا"}
				</button>
			</div>
		</div>
	);
}

/** Our own postman: a cap, a satchel, a red scooter (drawn here, no picture to load). */
function PostmanArt() {
	return (
		<svg className="gmc-pm" viewBox="0 0 260 200" role="presentation">
			<g className="gmc-pm-ride">
				{/* scooter */}
				<g className="gmc-pm-wheel" style={{ transformOrigin: "62px 168px" }}>
					<circle cx="62" cy="168" r="22" fill="#2b2b3a" />
					<circle cx="62" cy="168" r="9" fill="#c9ccd6" />
					<path d="M62 146v44M40 168h44" stroke="#8a8fa3" strokeWidth="3" />
				</g>
				<g className="gmc-pm-wheel" style={{ transformOrigin: "196px 168px" }}>
					<circle cx="196" cy="168" r="22" fill="#2b2b3a" />
					<circle cx="196" cy="168" r="9" fill="#c9ccd6" />
					<path d="M196 146v44M174 168h44" stroke="#8a8fa3" strokeWidth="3" />
				</g>
				<path d="M44 150c4-26 26-38 58-38h40l20 26h34c14 0 24 8 26 20H44z" fill="#e5484d" />
				<path d="M176 136l-8-58h-12" stroke="#4a4f63" strokeWidth="7" strokeLinecap="round" fill="none" />
				<rect x="146" y="70" width="26" height="9" rx="4" fill="#4a4f63" />
				<circle cx="190" cy="140" r="7" fill="#ffd76a" />
				{/* the rider */}
				<path d="M106 112c-4-22 2-46 22-50 16-3 26 8 26 26v24z" fill="#3f6fd8" />
				<path d="M120 112l-6 30h14l8-30z" fill="#2c3f7a" />
				<circle cx="136" cy="50" r="17" fill="#f3c9a3" />
				<path d="M118 46c0-14 10-22 20-22 11 0 19 7 19 17z" fill="#2c3f7a" />
				<path d="M150 41h17c3 0 3 5 0 5h-17z" fill="#1f2c57" />
				<circle cx="142" cy="51" r="2.2" fill="#2b2b3a" />
				<path d="M140 59c3 2 6 2 8 0" stroke="#a0522d" strokeWidth="2" fill="none" strokeLinecap="round" />
				<rect x="96" y="84" width="22" height="26" rx="4" fill="#b98545" />
				<path d="M100 84l18-22" stroke="#8a5f2c" strokeWidth="4" />
				{/* the arm that holds out the parcel */}
				<g className="gmc-pm-arm" style={{ transformOrigin: "146px 78px" }}>
					<path d="M146 78l26-6" stroke="#3f6fd8" strokeWidth="10" strokeLinecap="round" />
					<g className="gmc-pm-parcel">
						<rect x="166" y="48" width="34" height="28" rx="3" fill="#d9a35b" />
						<path d="M183 48v28M166 62h34" stroke="#b0303a" strokeWidth="4" />
						<path d="M183 48c-6-9-14-6-11 0M183 48c6-9 14-6 11 0" stroke="#b0303a" strokeWidth="3" fill="none" />
					</g>
				</g>
			</g>
			<g className="gmc-pm-bell-rings" stroke="#f4b63f" strokeWidth="3" strokeLinecap="round" fill="none">
				<path d="M150 66c-4-4-4-10 0-14" />
				<path d="M142 70c-8-7-8-18 0-25" />
			</g>
		</svg>
	);
}
