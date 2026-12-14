"use client";

import { type ReactNode, useEffect, useRef, useState } from "react";

import Icon from "../../../Icon";
import { fa } from "../../../format";
import { type CardView, lenOf } from "../api";
import { useCardAudio } from "../CardSound";

/**
 * The card types (2026-12-13, the kinds of joygram.io's other cards, in our own drawings and words): each
 * is a whole experience instead of «an opening, then the shared scenes». What they share is here.
 */
export type KindProps = { card: CardView; mode: "live" | "preview" | "demo"; end?: ReactNode; again: () => void };

export const clock = (s: number) => `${fa(Math.floor(s / 60))}:${fa(String(Math.floor(s % 60)).padStart(2, "0"))}`;

/** Photos for the template picker's preview: our own card pictures standing in for theirs. */
export const SAMPLE_PHOTOS = [
	{ name: "s1", url: "/bd/cards/S1.webp", caption: "اولین زمستون‌مون", date: "زمستون ۱۴۰۱" },
	{ name: "p6", url: "/bd/cards/P6.webp", caption: "روزی که گل خریدی", date: "بهار ۱۴۰۲" },
	{ name: "d3", url: "/bd/cards/D3.webp", caption: "خنده‌هات", date: "تابستون ۱۴۰۲" },
	{ name: "f3", url: "/bd/cards/F3.webp", caption: "همیشه شکوفه‌ای", date: "پاییز ۱۴۰۲" },
	{ name: "c2", url: "/bd/cards/C2.webp", caption: "تولدت", date: "۱۴۰۳" },
	{ name: "p3", url: "/bd/cards/P3.webp", caption: "ما دوتا", date: "امسال" },
];

/** A small voice player: play/pause, moving bars, the time. `autoplay` starts it after a tap that showed it. */
export function VoicePlay({ card, autoplay = false, label }: { card: CardView; autoplay?: boolean; label?: string }) {
	const audio = useRef<HTMLAudioElement>(null);
	const [playing, setPlaying] = useState(false);
	const [at, setAt] = useState(0);
	const [problem, setProblem] = useState(false);
	const total = card.voice?.seconds || 0;
	const music = useCardAudio();
	// (a voice the receiver already heard at the start is not started again by itself)
	const auto = autoplay && music.voiceAt !== "steps";
	useEffect(() => {
		if (!auto || !audio.current) return;
		audio.current.play().catch(() => undefined);
	}, [auto]);
	if (!card.voice) return null;
	const toggle = async () => {
		const a = audio.current;
		if (!a) return;
		if (a.paused) {
			try {
				await a.play();
			} catch {
				setProblem(true);
			}
		} else a.pause();
	};
	return (
		<div className="gmx-voice" data-playing={playing || undefined}>
			<button type="button" className="gmx-voice-btn" onClick={() => void toggle()} aria-label={playing ? "توقف صدا" : "پخش صدا"}>
				<Icon name={playing ? "pause" : "play"} />
			</button>
			<div className="gmx-voice-body">
				<span className="gmx-voice-label">{label ?? card.voice_label}</span>
				<span className="gmx-bars" aria-hidden="true">
					{Array.from({ length: 18 }, (_, i) => (
						<i key={i} style={{ "--h": `${30 + ((i * 47) % 70)}%`, "--d": `${(i % 5) * 0.09}s` } as React.CSSProperties} />
					))}
				</span>
				<span className="gmx-voice-time">
					{clock(at)}
					{total ? ` / ${clock(total)}` : ""}
				</span>
			</div>
			{problem ? <p className="gmc-sr-visible">این صدا روی این گوشی پخش نشد.</p> : null}
			<audio
				ref={audio}
				src={card.voice.url}
				preload="metadata"
				onPlay={() => {
					setPlaying(true);
					music.duck(true);
				}}
				onPause={() => {
					setPlaying(false);
					music.duck(false);
				}}
				onEnded={() => {
					setPlaying(false);
					music.duck(false);
				}}
				onTimeUpdate={(e) => setAt(e.currentTarget.currentTime)}
				onError={() => setProblem(true)}
			/>
		</div>
	);
}

/** The letter on paper («X عزیز،» only above our ready-made one). */
export function Letter({ card, className = "" }: { card: CardView; className?: string }) {
	if (!card.letter) return null;
	return (
		<div className={`gmx-letter ${className}`} data-len={lenOf(card.letter, 420, 700)}>
			{card.own_letter ? null : <p className="gmc-dear">{card.to} عزیز،</p>}
			<p className="gmc-letter">{card.letter}</p>
		</div>
	);
}

/** The sign-off and «دوباره ببین» (+ the page's own buttons). */
export function KindEnd({ card, end, again, children }: { card: CardView; end?: ReactNode; again: () => void; children?: ReactNode }) {
	const music = useCardAudio();
	useEffect(() => music.end(), [music]);
	return (
		<div className="gmc-end gmx-end">
			{children}
			<p className="gmc-sign" data-len={lenOf(card.sign_off, 30, 70)}>{card.sign_off}</p>
			<div className="gmc-end-actions">
				<button type="button" className="bd-secondary" onClick={again}>
					<Icon name="rotate-ccw" /> دوباره ببین
				</button>
				{end}
			</div>
		</div>
	);
}
