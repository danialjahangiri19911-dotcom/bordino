"use client";

import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";

import Icon from "../../Icon";
import { fa } from "../../format";
import type { CardView } from "./api";

import "./cards.css";

/**
 * A card as its receiver sees it (2026-12-12, after joygram.io's cards, drawn in Bordino's looks):
 * the template's opening to tap → the greeting → the letter, typed → the photos as polaroids → the
 * voice on a cassette → the sign-off. `demo` only loops the opening (the template picker's preview).
 */

type Scene = "opening" | "title" | "letter" | "photos" | "voice" | "end";

const reduced = () => typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

export const HOW_TO_OPEN: Record<string, string> = {
	envelope: "مهر رو لمس کن",
	gift: "سه بار روی جعبه بزن",
	cake: "شمع‌ها رو فوت کن (لمسشون کن)",
	cassette: "دکمهٔ پخش رو بزن",
	heart: "قلب رو لمس کن",
	scratch: "با انگشت روش رو بخراش",
	yalda: "انار رو بشکن",
};

export default function CardPlayer({ card, mode = "live", end }: { card: CardView; mode?: "live" | "preview" | "demo"; end?: ReactNode }) {
	const scenes = useMemo<Scene[]>(() => {
		const s: Scene[] = ["opening", "title", "letter"];
		if (card.photos.length) s.push("photos");
		if (card.voice) s.push("voice");
		s.push("end");
		return s;
	}, [card.photos.length, card.voice]);
	const [at, setAt] = useState(0);
	const [round, setRound] = useState(0);
	const scene = scenes[Math.min(at, scenes.length - 1)];
	const next = useCallback(() => setAt((i) => Math.min(i + 1, scenes.length - 1)), [scenes.length]);
	const back = () => setAt((i) => Math.max(0, i - 1));
	const again = () => {
		setAt(0);
		setRound((r) => r + 1);
	};
	// demo: the opening plays by itself, the greeting shows a moment, and it starts over
	useEffect(() => {
		if (mode !== "demo" || scene !== "title") return;
		const t = window.setTimeout(again, 2200);
		return () => window.clearTimeout(t);
	}, [mode, scene]);
	const sceneRef = useRef<HTMLDivElement>(null);
	useEffect(() => {
		if (mode !== "demo" && at > 0) sceneRef.current?.focus({ preventScroll: true });
	}, [at, mode]);

	return (
		<div className={`gmc-player gmc-t-${card.template} gmc-${mode}`} data-scene={scene}>
			<Backdrop template={card.template} />
			{mode !== "demo" && scene !== "opening" ? (
				<ol className="gmc-dots" aria-label={`بخش ${fa(at)} از ${fa(scenes.length - 1)}`}>
					{scenes.slice(1).map((s, i) => (
						<li key={s} data-on={i + 1 <= at || undefined} />
					))}
				</ol>
			) : null}
			<div className="gmc-scene" ref={sceneRef} tabIndex={-1} key={`${round}-${scene}`}>
				{scene === "opening" ? <Opening card={card} auto={mode === "demo"} onOpen={next} /> : null}
				{scene === "title" ? <TitleScene card={card} /> : null}
				{scene === "letter" ? <LetterScene card={card} onDone={next} /> : null}
				{scene === "photos" ? <PhotosScene card={card} onDone={next} /> : null}
				{scene === "voice" ? <VoiceScene card={card} /> : null}
				{scene === "end" ? (
					<div className="gmc-end">
						<p className="gmc-sign">{card.sign_off}</p>
						<div className="gmc-end-actions">
							<button type="button" className="bd-secondary" onClick={again}>
								<Icon name="rotate-ccw" /> دوباره ببین
							</button>
							{end}
						</div>
					</div>
				) : null}
			</div>
			{mode !== "demo" && scene !== "opening" && scene !== "end" && scene !== "letter" && scene !== "photos" ? (
				<div className="gmc-nav">
					<button type="button" className="bd-text-btn" onClick={back} aria-label="قبلی">
						<Icon name="arrow-right" />
					</button>
					<button type="button" className="bd-action gmc-next" onClick={next}>
						بعدی <Icon name="arrow-left" />
					</button>
				</div>
			) : null}
			{mode === "demo" && scene === "opening" ? <p className="gmc-how">{HOW_TO_OPEN[card.template]}</p> : null}
		</div>
	);
}

/** Soft shapes behind every scene, by template. */
function Backdrop({ template }: { template: string }) {
	const shapes = useMemo(() => {
		const kinds: Record<string, string[]> = {
			cake: ["🎈", "⭐", "🎈", "✨"],
			gift: ["🎀", "⭐", "✨", "🎈"],
			heart: ["💗", "💕", "✨", "💗"],
			yalda: ["✨", "🌙", "⭐", "✨"],
			cassette: ["🎵", "🎶", "✨", "🎵"],
		};
		const set = kinds[template] ?? ["✨", "💌", "⭐", "✨"];
		return Array.from({ length: 10 }, (_, i) => ({ c: set[i % set.length], x: (i * 37) % 100, d: 9 + ((i * 7) % 8), delay: -((i * 13) % 17) }));
	}, [template]);
	return (
		<div className="gmc-backdrop" aria-hidden="true">
			{shapes.map((s, i) => (
				<span key={i} style={{ insetInlineStart: `${s.x}%`, animationDuration: `${s.d}s`, animationDelay: `${s.delay}s` }}>
					{s.c}
				</span>
			))}
		</div>
	);
}

function Confetti({ n = 36 }: { n?: number }) {
	const bits = useMemo(() => Array.from({ length: n }, (_, i) => ({ x: (i * 53) % 100, d: 1.6 + ((i * 7) % 10) / 10, delay: ((i * 11) % 10) / 20, c: i % 5, r: (i * 47) % 360 })), [n]);
	return (
		<div className="gmc-confetti" aria-hidden="true">
			{bits.map((b, i) => (
				<i key={i} data-c={b.c} style={{ insetInlineStart: `${b.x}%`, animationDuration: `${b.d}s`, animationDelay: `${b.delay}s`, rotate: `${b.r}deg` }} />
			))}
		</div>
	);
}

// ── openings ──

function Opening({ card, auto, onOpen }: { card: CardView; auto: boolean; onOpen: () => void }) {
	const props = { card, auto, onOpen };
	switch (card.template) {
		case "gift":
			return <GiftOpening {...props} />;
		case "cake":
			return <CakeOpening {...props} />;
		case "cassette":
			return <CassetteOpening {...props} />;
		case "heart":
			return <HeartOpening {...props} />;
		case "scratch":
			return <ScratchOpening {...props} />;
		case "yalda":
			return <YaldaOpening {...props} />;
		default:
			return <EnvelopeOpening {...props} />;
	}
}

type OpeningProps = { card: CardView; auto: boolean; onOpen: () => void };

/** Calls `open` once after a moment when the opening plays by itself (the picker's demo). */
function useAuto(auto: boolean, step: () => void, times = 1, every = 1300) {
	const ref = useRef(step);
	ref.current = step;
	useEffect(() => {
		if (!auto) return;
		const timers = Array.from({ length: times }, (_, i) => window.setTimeout(() => ref.current(), 1200 + i * every));
		return () => timers.forEach((t) => window.clearTimeout(t));
	}, [auto, times, every]);
}

/** After the opening's own animation, the card moves on. */
function useFinish(onOpen: () => void) {
	const done = useRef(false);
	const open = useRef(onOpen);
	open.current = onOpen;
	return useCallback((ms: number) => {
		if (done.current) return;
		done.current = true;
		window.setTimeout(() => open.current(), reduced() ? 150 : ms);
	}, []);
}

function OpeningFrame({ card, children, hint }: { card: CardView; children: ReactNode; hint: string }) {
	return (
		<div className="gmc-opening">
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

function EnvelopeOpening({ card, auto, onOpen }: OpeningProps) {
	const [open, setOpen] = useState(false);
	const finish = useFinish(onOpen);
	const go = () => {
		if (open) return;
		setOpen(true);
		finish(1500);
	};
	useAuto(auto, go);
	return (
		<OpeningFrame card={card} hint={HOW_TO_OPEN.envelope}>
			<div className="gmc-envelope" data-open={open || undefined}>
				<div className="gmc-env-letter" aria-hidden="true">
					<span>{card.title}</span>
				</div>
				<div className="gmc-env-body" aria-hidden="true" />
				<div className="gmc-env-flap" aria-hidden="true" />
				<button type="button" className="gmc-seal" onClick={go} aria-label={`باز کردن پاکت؛ ${HOW_TO_OPEN.envelope}`}>
					<span aria-hidden="true">{(card.from || card.to || "♥").trim().charAt(0) || "♥"}</span>
				</button>
			</div>
		</OpeningFrame>
	);
}

function GiftOpening({ card, auto, onOpen }: OpeningProps) {
	const [taps, setTaps] = useState(0);
	const finish = useFinish(onOpen);
	const tap = () =>
		setTaps((n) => {
			if (n >= 3) return n;
			if (n + 1 === 3) finish(1300);
			return n + 1;
		});
	useAuto(auto, tap, 3, 700);
	const left = 3 - taps;
	return (
		<OpeningFrame card={card} hint={left > 0 && left < 3 ? `${fa(left)} بار دیگه!` : HOW_TO_OPEN.gift}>
			<button type="button" className="gmc-gift" data-taps={taps} onClick={tap} aria-label={`جعبهٔ کادو؛ ${left > 0 ? `${fa(left)} ضربهٔ دیگر تا باز شدن` : "باز شد"}`}>
				<span className="gmc-gift-lid" aria-hidden="true">
					<span className="gmc-gift-bow" />
				</span>
				<span className="gmc-gift-box" aria-hidden="true" />
			</button>
			{taps >= 3 ? <Confetti /> : null}
		</OpeningFrame>
	);
}

function CakeOpening({ card, auto, onOpen }: OpeningProps) {
	const [out, setOut] = useState([false, false, false]);
	const finish = useFinish(onOpen);
	const blow = (i: number) =>
		setOut((o) => {
			if (o[i]) return o;
			const n = o.map((v, j) => (j === i ? true : v));
			if (n.every(Boolean)) finish(1200);
			return n;
		});
	useEffect(() => {
		if (!auto) return;
		const t = [window.setTimeout(() => blow(0), 1100), window.setTimeout(() => blow(1), 1600), window.setTimeout(() => blow(2), 2100)];
		return () => t.forEach((x) => window.clearTimeout(x));
	}, [auto]); // eslint-disable-line react-hooks/exhaustive-deps
	const left = out.filter((v) => !v).length;
	return (
		<OpeningFrame card={card} hint={left ? HOW_TO_OPEN.cake : "تولدت مبارک! 🎉"}>
			<div className="gmc-cake">
				<div className="gmc-candles">
					{out.map((o, i) => (
						<button key={i} type="button" className="gmc-candle" data-out={o || undefined} onClick={() => blow(i)} aria-label={`شمع ${fa(i + 1)}${o ? "، خاموش شد" : ""}`} disabled={o}>
							<span className="gmc-flame" aria-hidden="true" />
							<span className="gmc-smoke" aria-hidden="true" />
						</button>
					))}
				</div>
				<div className="gmc-cake-top" aria-hidden="true" />
				<div className="gmc-cake-body" aria-hidden="true" />
				<div className="gmc-cake-plate" aria-hidden="true" />
			</div>
			<p className="gmc-sr" aria-live="polite">
				{left ? `${fa(left)} شمع روشن مانده` : "همهٔ شمع‌ها خاموش شد"}
			</p>
			{!left ? <Confetti /> : null}
		</OpeningFrame>
	);
}

function Cassette({ playing, label }: { playing: boolean; label: string }) {
	return (
		<div className="gmc-tape" data-playing={playing || undefined} aria-hidden="true">
			<span className="gmc-tape-label">{label}</span>
			<span className="gmc-tape-window">
				<span className="gmc-reel" />
				<span className="gmc-reel" />
			</span>
		</div>
	);
}

function CassetteOpening({ card, auto, onOpen }: OpeningProps) {
	const [on, setOn] = useState(false);
	const finish = useFinish(onOpen);
	const go = () => {
		if (on) return;
		setOn(true);
		finish(1400);
	};
	useAuto(auto, go);
	return (
		<OpeningFrame card={card} hint={HOW_TO_OPEN.cassette}>
			<Cassette playing={on} label={`برای ${card.to}`} />
			<button type="button" className="gmc-play-big" onClick={go} aria-label="پخش">
				<Icon name="play" />
			</button>
		</OpeningFrame>
	);
}

function HeartOpening({ card, auto, onOpen }: OpeningProps) {
	const [beats, setBeats] = useState(0);
	const finish = useFinish(onOpen);
	const tap = () =>
		setBeats((n) => {
			if (n >= 4) return n;
			if (n + 1 === 4) finish(1300);
			return n + 1;
		});
	useAuto(auto, tap, 4, 500);
	return (
		<OpeningFrame card={card} hint={beats ? "بازم!" : HOW_TO_OPEN.heart}>
			<button type="button" className="gmc-heart" data-beats={beats} onClick={tap} aria-label={`قلب؛ ${beats >= 4 ? "باز شد" : `${fa(4 - beats)} لمس دیگر`}`}>
				<svg viewBox="0 0 24 24" aria-hidden="true">
					<path d="M12 21s-7.5-4.6-9.6-9.3C.9 8.3 3 4.5 6.7 4.5c2.1 0 3.6 1.2 5.3 3.1 1.7-1.9 3.2-3.1 5.3-3.1 3.7 0 5.8 3.8 4.3 7.2C19.5 16.4 12 21 12 21z" />
				</svg>
			</button>
			{beats >= 4 ? (
				<div className="gmc-petals" aria-hidden="true">
					{Array.from({ length: 14 }, (_, i) => (
						<i key={i} style={{ rotate: `${i * 26}deg` }} />
					))}
				</div>
			) : null}
		</OpeningFrame>
	);
}

function ScratchOpening({ card, auto, onOpen }: OpeningProps) {
	const canvas = useRef<HTMLCanvasElement>(null);
	const [clear, setClear] = useState(false);
	const finish = useFinish(onOpen);
	const reveal = useCallback(() => {
		setClear(true);
		finish(1600);
	}, [finish]);
	useEffect(() => {
		const c = canvas.current;
		if (!c) return;
		const r = c.getBoundingClientRect();
		const dpr = Math.min(2, window.devicePixelRatio || 1);
		c.width = Math.max(1, Math.round(r.width * dpr));
		c.height = Math.max(1, Math.round(r.height * dpr));
		const ctx = c.getContext("2d");
		if (!ctx) return;
		ctx.scale(dpr, dpr);
		const g = ctx.createLinearGradient(0, 0, r.width, r.height);
		g.addColorStop(0, "#c9ccd6");
		g.addColorStop(0.5, "#eef0f5");
		g.addColorStop(1, "#b7bbc8");
		ctx.fillStyle = g;
		ctx.fillRect(0, 0, r.width, r.height);
		ctx.fillStyle = "rgba(60,60,80,.55)";
		ctx.font = "700 18px Vazirmatn, sans-serif";
		ctx.textAlign = "center";
		ctx.fillText("این‌جا رو بخراش ✨", r.width / 2, r.height / 2 + 6);
		ctx.globalCompositeOperation = "destination-out";
	}, []);
	useEffect(() => {
		if (!auto) return;
		const t = window.setTimeout(reveal, 1500);
		return () => window.clearTimeout(t);
	}, [auto, reveal]);
	const drawing = useRef(false);
	const scratch = (e: React.PointerEvent<HTMLCanvasElement>) => {
		if (!drawing.current || clear) return;
		const c = e.currentTarget;
		const ctx = c.getContext("2d");
		if (!ctx) return;
		const r = c.getBoundingClientRect();
		ctx.beginPath();
		ctx.arc(e.clientX - r.left, e.clientY - r.top, 22, 0, Math.PI * 2);
		ctx.fill();
	};
	const measure = () => {
		const c = canvas.current;
		const ctx = c?.getContext("2d");
		if (!c || !ctx || clear) return;
		const data = ctx.getImageData(0, 0, c.width, c.height).data;
		let gone = 0;
		let all = 0;
		for (let i = 3; i < data.length; i += 64) {
			all += 1;
			if (data[i] === 0) gone += 1;
		}
		if (all && gone / all > 0.45) reveal();
	};
	return (
		<OpeningFrame card={card} hint={HOW_TO_OPEN.scratch}>
			<div className="gmc-scratch" data-clear={clear || undefined}>
				<p className="gmc-scratch-text">{card.title}</p>
				<canvas
					ref={canvas}
					aria-hidden="true"
					onPointerDown={(e) => {
						drawing.current = true;
						e.currentTarget.setPointerCapture(e.pointerId);
						scratch(e);
					}}
					onPointerMove={scratch}
					onPointerUp={() => {
						drawing.current = false;
						measure();
					}}
					onPointerCancel={() => {
						drawing.current = false;
					}}
				/>
			</div>
			<button type="button" className="bd-text-btn gmc-skip" onClick={reveal}>
				نمی‌تونم بخراشم؛ همین‌جوری نشونم بده
			</button>
		</OpeningFrame>
	);
}

function YaldaOpening({ card, auto, onOpen }: OpeningProps) {
	const [open, setOpen] = useState(false);
	const finish = useFinish(onOpen);
	const go = () => {
		if (open) return;
		setOpen(true);
		finish(1500);
	};
	useAuto(auto, go);
	return (
		<OpeningFrame card={card} hint={HOW_TO_OPEN.yalda}>
			<button type="button" className="gmc-pom" data-open={open || undefined} onClick={go} aria-label="شکستن انار">
				<span className="gmc-pom-half gmc-pom-a" aria-hidden="true" />
				<span className="gmc-pom-half gmc-pom-b" aria-hidden="true" />
				<span className="gmc-pom-crown" aria-hidden="true" />
				<span className="gmc-seeds" aria-hidden="true">
					{Array.from({ length: 18 }, (_, i) => (
						<i key={i} style={{ "--a": `${i * 20}deg`, "--d": `${60 + (i % 4) * 22}px` } as React.CSSProperties} />
					))}
				</span>
			</button>
		</OpeningFrame>
	);
}

// ── the scenes after the opening ──

function TitleScene({ card }: { card: CardView }) {
	return (
		<div className="gmc-title-scene">
			<Confetti n={28} />
			<h2 className="gmc-big">{card.title}</h2>
		</div>
	);
}

/** Splits text into what a reader sees as letters (emoji and Persian joins kept whole). */
function graphemes(text: string): string[] {
	const Seg = (Intl as unknown as { Segmenter?: new (l: string, o: { granularity: string }) => { segment: (t: string) => Iterable<{ segment: string }> } }).Segmenter;
	if (Seg) return Array.from(new Seg("fa", { granularity: "grapheme" }).segment(text), (s) => s.segment);
	return Array.from(text);
}

function LetterScene({ card, onDone }: { card: CardView; onDone: () => void }) {
	const parts = useMemo(() => graphemes(card.letter), [card.letter]);
	const [shown, setShown] = useState(() => (reduced() ? parts.length : 0));
	const done = shown >= parts.length;
	useEffect(() => {
		if (done) return;
		const t = window.setInterval(() => setShown((n) => Math.min(parts.length, n + 2)), 45);
		return () => window.clearInterval(t);
	}, [done, parts.length]);
	return (
		<div className="gmc-letter-scene">
			<div className="gmc-paper">
				{card.own_letter ? null : <p className="gmc-dear">{card.to} عزیز،</p>}
				<p className="gmc-letter" aria-hidden={!done || undefined}>
					{parts.slice(0, shown).join("")}
					{!done ? <span className="gmc-caret" /> : null}
				</p>
				{!done ? <p className="gmc-sr">{card.letter}</p> : null}
			</div>
			<div className="gmc-nav">
				<span />
				<button type="button" className="bd-action gmc-next" onClick={() => (done ? onDone() : setShown(parts.length))}>
					{done ? "بعدی" : "همه‌ش رو نشون بده"} <Icon name="arrow-left" />
				</button>
			</div>
		</div>
	);
}

function PhotosScene({ card, onDone }: { card: CardView; onDone: () => void }) {
	const [i, setI] = useState(0);
	const last = i >= card.photos.length - 1;
	return (
		<div className="gmc-photos-scene">
			<div className="gmc-stack">
				{card.photos.map((p, j) =>
					j < i ? null : (
						<figure key={p.name} className="gmc-polaroid" data-top={j === i || undefined} style={{ rotate: `${((j * 7) % 11) - 5}deg`, zIndex: card.photos.length - j }} aria-hidden={j !== i || undefined}>
							<img src={p.url} alt={j === i ? p.caption || `عکس ${fa(j + 1)}` : ""} loading={j <= i + 1 ? "eager" : "lazy"} />
							<figcaption>{p.caption}</figcaption>
						</figure>
					),
				)}
			</div>
			<p className="gmc-count">
				{fa(i + 1)} از {fa(card.photos.length)}
			</p>
			<div className="gmc-nav">
				<button type="button" className="bd-text-btn" disabled={i === 0} onClick={() => setI((n) => Math.max(0, n - 1))} aria-label="عکس قبلی">
					<Icon name="arrow-right" />
				</button>
				<button type="button" className="bd-action gmc-next" onClick={() => (last ? onDone() : setI((n) => n + 1))}>
					{last ? "بعدی" : "عکس بعدی"} <Icon name="arrow-left" />
				</button>
			</div>
		</div>
	);
}

function VoiceScene({ card }: { card: CardView }) {
	const audio = useRef<HTMLAudioElement>(null);
	const [playing, setPlaying] = useState(false);
	const [progress, setProgress] = useState(0);
	const [problem, setProblem] = useState(false);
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
		<div className="gmc-voice-scene">
			<p className="gmc-voice-label">{card.voice_label}</p>
			<Cassette playing={playing} label={card.from ? `از طرف ${card.from}` : "صدای من"} />
			<button type="button" className="gmc-play-big" onClick={() => void toggle()} aria-label={playing ? "توقف" : "پخش صدا"}>
				<Icon name={playing ? "pause" : "play"} />
			</button>
			<div className="gmc-bar" aria-hidden="true">
				<span style={{ inlineSize: `${progress * 100}%` }} />
			</div>
			{problem ? <p className="gmc-sr-visible">این صدا روی این گوشی پخش نشد.</p> : null}
			<audio
				ref={audio}
				src={card.voice.url}
				preload="metadata"
				onPlay={() => setPlaying(true)}
				onPause={() => setPlaying(false)}
				onEnded={() => {
					setPlaying(false);
					setProgress(1);
				}}
				onTimeUpdate={(e) => {
					const a = e.currentTarget;
					const total = Number.isFinite(a.duration) && a.duration > 0 ? a.duration : card.voice?.seconds || 0;
					if (total) setProgress(Math.min(1, a.currentTime / total));
				}}
				onError={() => setProblem(true)}
			/>
		</div>
	);
}
