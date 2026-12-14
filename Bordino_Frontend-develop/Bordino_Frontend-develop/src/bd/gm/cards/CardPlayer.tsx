"use client";

import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";

import Icon from "../../Icon";
import { fa } from "../../format";
import { type CardView, lenOf } from "./api";
import { WithPostman, useCardAudio } from "./CardSound";
import { KINDS } from "./kinds";
import { HOW, OPENINGS } from "./openings";
import { Confetti, type OpeningProps, OpeningFrame, reduced, useAuto, useFinish, useLater, useSfx } from "./openings/kit";
import { setSoundOn, soundOn } from "./openings/sound";

import "./cards.css";

/**
 * A card as its receiver sees it (2026-12-12, after joygram.io's cards, drawn in Bordino's looks):
 * the template's opening to tap → the greeting → the letter, typed → the photos as polaroids → the
 * voice on a cassette → the sign-off. `demo` only loops the opening (the template picker's preview).
 */

type Scene = "opening" | "title" | "letter" | "photos" | "voice" | "end";

export const HOW_TO_OPEN: Record<string, string> = {
	...HOW,
	envelope: "مهر رو لمس کن",
	cassette: "دکمهٔ پخش رو بزن",
	scratch: "با انگشت روش رو بخراش",
	yalda: "انار رو بشکن",
};

export default function CardPlayer({ card, mode = "live", end }: { card: CardView; mode?: "live" | "preview" | "demo"; end?: ReactNode }) {
	const inner = KINDS[card.template] ? <KindPlayer card={card} mode={mode} end={end} /> : <ClassicPlayer card={card} mode={mode} end={end} />;
	// (2026-12-14: every card, old ones too, starts at the postman — not the template picker's preview)
	return mode === "demo" ? inner : <WithPostman card={card}>{inner}</WithPostman>;
}

/** A card type (2026-12-13, bd/gm/cards/kinds): its own experience in the same frame, with the sound switch. */
function KindPlayer({ card, mode, end }: { card: CardView; mode: "live" | "preview" | "demo"; end?: ReactNode }) {
	const Kind = KINDS[card.template];
	const [round, setRound] = useState(0);
	const again = useCallback(() => setRound((r) => r + 1), []);
	return (
		<div className={`gmc-player gmx gmx-t-${card.template} gmc-${mode}`}>
			<Backdrop template={card.template} />
			{mode !== "demo" ? <SoundToggle /> : null}
			<div className="gmc-scene gmx-scene">
				<Kind key={round} card={card} mode={mode} end={end} again={again} />
			</div>
		</div>
	);
}

function ClassicPlayer({ card, mode, end }: { card: CardView; mode: "live" | "preview" | "demo"; end?: ReactNode }) {
	const scenes = useMemo<Scene[]>(() => {
		const s: Scene[] = ["opening", "title", "letter"];
		if (card.photos.length) s.push("photos");
		// (a voice heard from the start is not a scene of its own; the end offers it again)
		if (card.voice && card.voice.at !== "steps") s.push("voice");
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
			{mode !== "demo" ? <SoundToggle /> : null}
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
					<EndScene card={card} live={mode !== "demo"}>
						<button type="button" className="bd-secondary" onClick={again}>
							<Icon name="rotate-ccw" /> دوباره ببین
						</button>
						{end}
					</EndScene>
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

/** The card's end: the sign-off (and the maker's music, when it plays at the end). */
function EndScene({ card, live, children }: { card: CardView; live: boolean; children: ReactNode }) {
	const audio = useCardAudio();
	useEffect(() => {
		if (live) audio.end();
	}, [live, audio]);
	return (
		<div className="gmc-end">
			<p className="gmc-sign" data-len={lenOf(card.sign_off, 30, 70)}>{card.sign_off}</p>
			{card.voice && card.voice.at === "steps" ? <VoiceAgain card={card} /> : null}
			<div className="gmc-end-actions">{children}</div>
		</div>
	);
}

/** The voice that played at the start, once more if they want. */
function VoiceAgain({ card }: { card: CardView }) {
	const a = useRef<HTMLAudioElement>(null);
	const audio = useCardAudio();
	const [playing, setPlaying] = useState(false);
	return (
		<>
			<button type="button" className="bd-text-btn gmc-voice-again" onClick={() => (a.current?.paused ? void a.current.play().catch(() => undefined) : a.current?.pause())}>
				<Icon name={playing ? "pause" : "volume-2"} /> {playing ? "توقف صدا" : "صداش رو دوباره بشنو"}
			</button>
			<audio
				ref={a}
				src={card.voice?.url}
				preload="none"
				onPlay={() => {
					setPlaying(true);
					audio.duck(true);
				}}
				onPause={() => {
					setPlaying(false);
					audio.duck(false);
				}}
			/>
		</>
	);
}

/** The openings' sounds — and the card's music — on or off (kept on this phone). */
function SoundToggle() {
	const [on, setOn] = useState(true);
	const audio = useCardAudio();
	useEffect(() => setOn(soundOn()), []);
	return (
		<button
			type="button"
			className="bd-text-btn gmc-sound"
			aria-pressed={on}
			aria-label={on ? "صدا روشنه؛ خاموشش کن" : "صدا خاموشه؛ روشنش کن"}
			onClick={() => {
				setSoundOn(!on);
				audio.mute(on);
				setOn(!on);
			}}
		>
			<span aria-hidden="true">{on ? "🔊" : "🔇"}</span>
		</button>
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
			mistletoe: ["❄️", "💕", "✨", "❄️"],
			snowglobe: ["❄️", "✨", "❄️", "⭐"],
			snowman: ["❄️", "❄️", "✨", "⭐"],
			wakeup: ["❄️", "💤", "✨", "❄️"],
			penguins: ["💕", "❄️", "✨", "💐"],
			rosecake: ["🌹", "✨", "🎈", "💗"],
			camera: ["📸", "✨", "⭐", "💗"],
			dog: ["🦴", "🐾", "✨", "💗"],
			surprise: ["✨", "⭐", "🎈", "✨"],
			slot: ["🪙", "⭐", "✨", "💎"],
			voicenote: ["🎵", "💌", "✨", "🎶"],
			wheel: ["🎈", "⭐", "💗", "✨"],
			story: ["🎞️", "✨", "⭐", "🎬"],
			scrapbook: ["✿", "📎", "✨", "♡"],
			bloom: ["🌸", "🌼", "✨", "🌷"],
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

// ── openings ──

function Opening({ card, auto, onOpen }: { card: CardView; auto: boolean; onOpen: () => void }) {
	const props = { card, auto, onOpen };
	const Drawn = OPENINGS[card.template];
	if (Drawn) return <Drawn {...props} />;
	switch (card.template) {
		case "cassette":
			return <CassetteOpening {...props} />;
		case "scratch":
			return <ScratchOpening {...props} />;
		case "yalda":
			return <YaldaOpening {...props} />;
		default:
			return <EnvelopeOpening {...props} />;
	}
}

/**
 * The envelope (2026-12-13): layers back to front — the inside, the flap, the letter, the front pocket,
 * the seal. The letter stays BEHIND the front pocket the whole way up (only what has left the pocket
 * shows), and comes forward only once it is fully out, so it never jumps in front of the envelope.
 * Phases: 1 seal cracks + flap swings up · 2 the letter slides out · 3 it comes forward, the envelope drops.
 */
function EnvelopeOpening({ card, auto, onOpen }: OpeningProps) {
	const [phase, setPhase] = useState(0);
	const finish = useFinish(onOpen);
	const later = useLater();
	const play = useSfx(auto);
	const go = () => {
		if (phase) return;
		setPhase(1);
		play("rip");
		if (reduced()) {
			setPhase(3);
			finish(150);
			return;
		}
		later(650, () => {
			setPhase(2);
			play("rustle");
			play("rustle", 380);
			play("whoosh", 700);
		});
		later(2000, () => {
			setPhase(3);
			play("chime");
		});
		finish(2900);
	};
	useAuto(auto, go);
	return (
		<OpeningFrame card={card} hint={HOW_TO_OPEN.envelope}>
			<div className="gmc-envelope" data-phase={phase || undefined}>
				<div className="gmc-env-back" aria-hidden="true" />
				<div className="gmc-env-flap" aria-hidden="true" />
				<div className="gmc-env-letter" aria-hidden="true">
					<span data-len={lenOf(card.title, 34, 70)}>{card.title}</span>
				</div>
				<div className="gmc-env-body" aria-hidden="true" />
				<button type="button" className="gmc-seal" onClick={go} aria-disabled={phase > 0 || undefined} aria-label={`باز کردن پاکت؛ ${HOW_TO_OPEN.envelope}`}>
					<span aria-hidden="true">{(card.from || card.to || "♥").trim().charAt(0) || "♥"}</span>
				</button>
			</div>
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
				<p className="gmc-scratch-text" data-len={lenOf(card.title, 34, 70)}>{card.title}</p>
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
			<h2 className="gmc-big" data-len={lenOf(card.title, 34, 70)}>{card.title}</h2>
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
	const paper = useRef<HTMLDivElement>(null);
	// a long letter scrolls inside the paper; while it is being typed, the paper follows the last line
	useEffect(() => {
		const el = paper.current;
		if (el && !done && el.scrollHeight > el.clientHeight) el.scrollTop = el.scrollHeight;
	}, [shown, done]);
	useEffect(() => {
		if (done) return;
		const t = window.setInterval(() => setShown((n) => Math.min(parts.length, n + 2)), 45);
		return () => window.clearInterval(t);
	}, [done, parts.length]);
	return (
		<div className="gmc-letter-scene">
			<div className="gmc-paper" ref={paper} data-len={lenOf(card.letter, 420, 700)}>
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
							<figcaption data-len={lenOf(p.caption, 30, 55)}>{p.caption}</figcaption>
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
	const music = useCardAudio();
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
			<p className="gmc-voice-label" data-len={lenOf(card.voice_label, 30, 55)}>{card.voice_label}</p>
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
					setProgress(1);
					music.duck(false);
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
