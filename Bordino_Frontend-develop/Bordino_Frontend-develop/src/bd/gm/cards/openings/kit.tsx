"use client";

import { type CSSProperties, type ReactNode, useCallback, useEffect, useMemo, useRef } from "react";

import type { CardView } from "../api";
import { type Sfx, sfx } from "./sound";

/** What every opening gets: the card, whether it plays by itself (the picker's demo), and «open». */
export type OpeningProps = { card: CardView; auto: boolean; onOpen: () => void };

export const reduced = () => typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/**
 * The pictures made for the openings (docs/gamemaster-redesign/OPENINGS-ART.md), as
 * public/bd/cards/<code>.webp. A code listed here is drawn from its picture; any other shows its
 * stand-in until the picture is added.
 */
export const ART = new Set<string>(
	// all 26 arrived 2026-12-13 (openings_assets_complete.zip)
	["P1", "P2", "P3", "P4", "P5", "P6", "M1", "S1", "S2", "S3", "S4", "S5", "C1", "C2", "K1", "B1", "B2", "G1", "G2", "L1", "L2", "H1", "D1", "D2", "D3", "F1", "F2", "F3"],
);

const STAND_IN: Record<string, string> = {
	P1: "🐧",
	P2: "🐧",
	P3: "🐧💋🐧",
	P4: "😴",
	P5: "🐧",
	P6: "🐧💐🐧",
	M1: "🌿",
	S3: "⛄",
	S5: "🌲",
	D1: "🐶",
	D2: "😆",
	D3: "🤣",
	F1: "🌱",
	F2: "🌷",
	F3: "🌸",
	C1: "🎂",
	C2: "🎂",
	B1: "📦",
	B2: "📦",
	H1: "❤️",
};

/** One of the openings' pictures (or its stand-in), `size` wide. */
export function Art({ code, size, className = "", style }: { code: string; size: string; className?: string; style?: CSSProperties }) {
	const css = { "--art": size, ...style } as CSSProperties;
	if (ART.has(code)) return <img className={`gmc-art ${className}`} src={`/bd/cards/${code}.webp`} alt="" draggable={false} style={css} />;
	return (
		<span className={`gmc-art gmc-art-standin ${className}`} data-code={code} style={css} aria-hidden="true">
			{STAND_IN[code] ?? "✨"}
		</span>
	);
}
export const hasArt = (code: string) => ART.has(code);

/** Calls `step` `times` times, `every` ms apart, when the opening plays by itself. */
export function useAuto(auto: boolean, step: () => void, times = 1, every = 1300, first = 1200) {
	const ref = useRef(step);
	ref.current = step;
	useEffect(() => {
		if (!auto) return;
		const timers = Array.from({ length: times }, (_, i) => window.setTimeout(() => ref.current(), first + i * every));
		return () => timers.forEach((t) => window.clearTimeout(t));
	}, [auto, times, every, first]);
}

/** After the opening's own animation, the card moves on (once). */
export function useFinish(onOpen: () => void) {
	const done = useRef(false);
	const open = useRef(onOpen);
	open.current = onOpen;
	return useCallback((ms: number) => {
		if (done.current) return;
		done.current = true;
		window.setTimeout(() => open.current(), reduced() ? 150 : ms);
	}, []);
}

/** Timers that are cleared when the opening goes away. */
export function useLater() {
	const timers = useRef<number[]>([]);
	useEffect(() => () => timers.current.forEach((t) => window.clearTimeout(t)), []);
	return useCallback((ms: number, fn: () => void) => {
		timers.current.push(window.setTimeout(fn, ms));
	}, []);
}

/** Sounds for a receiver's taps; silent in the demo. */
export function useSfx(auto: boolean) {
	return useCallback((kind: Sfx, delay = 0) => {
		if (auto) return;
		if (delay) window.setTimeout(() => sfx(kind), delay);
		else sfx(kind);
	}, [auto]);
}

export function OpeningFrame({ card, children, hint, className = "" }: { card: CardView; children: ReactNode; hint: string; className?: string }) {
	return (
		<div className={`gmc-opening ${className}`}>
			<p className="gmc-for">
				برای <b>{card.to}</b>
			</p>
			{children}
			<p className="gmc-hint" aria-hidden="true">
				{hint}
			</p>
		</div>
	);
}

export function Confetti({ n = 36 }: { n?: number }) {
	const bits = useMemo(() => Array.from({ length: n }, (_, i) => ({ x: (i * 53) % 100, d: 1.6 + ((i * 7) % 10) / 10, delay: ((i * 11) % 10) / 20, c: i % 5, r: (i * 47) % 360 })), [n]);
	return (
		<div className="gmc-confetti" aria-hidden="true">
			{bits.map((b, i) => (
				<i key={i} data-c={b.c} style={{ insetInlineStart: `${b.x}%`, animationDuration: `${b.d}s`, animationDelay: `${b.delay}s`, rotate: `${b.r}deg` }} />
			))}
		</div>
	);
}

/** Bits flying out from the middle of their parent: hearts, petals, sparkles or snow puffs. */
export function Burst({ n = 18, kind = "spark", spread = 140 }: { n?: number; kind?: "spark" | "heart" | "petal" | "puff" | "coin"; spread?: number }) {
	const bits = useMemo(
		() => Array.from({ length: n }, (_, i) => ({ a: (360 / n) * i + ((i * 37) % 20), d: spread * (0.55 + ((i * 29) % 45) / 100), delay: ((i * 13) % 10) / 40, c: i % 4 })),
		[n, spread],
	);
	return (
		<div className="gmc-burst" data-kind={kind} aria-hidden="true">
			{bits.map((b, i) => (
				<i key={i} data-c={b.c} style={{ "--a": `${b.a}deg`, "--d": `${b.d}px`, animationDelay: `${b.delay}s` } as CSSProperties}>
					{kind === "heart" ? "♥" : null}
				</i>
			))}
		</div>
	);
}

/** Hearts rising from a spot, for a while. */
export function Hearts({ n = 7 }: { n?: number }) {
	return (
		<div className="gmc-hearts" aria-hidden="true">
			{Array.from({ length: n }, (_, i) => (
				<i key={i} style={{ "--dx": `${((i * 23) % 60) - 30}px`, animationDelay: `${i * 0.28}s` } as CSSProperties}>
					♥
				</i>
			))}
		</div>
	);
}

/** The receiver's names line: «علی و سارا», or just «سارا». */
export const pair = (card: CardView) => (card.from ? `${card.from} و ${card.to}` : card.to);
