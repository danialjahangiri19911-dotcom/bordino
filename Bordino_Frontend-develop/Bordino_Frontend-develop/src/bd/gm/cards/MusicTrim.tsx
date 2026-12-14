"use client";

import { useEffect, useRef, useState } from "react";

import Icon from "../../Icon";
import { fa } from "../../format";
import { Notice } from "../../ui";
import { type CardSound, type Music, type SoundAt, uploadMusic } from "./api";

import { gameErrorMessage } from "@/api/games/request";

const BARS = 96;
const FADE = 1.5;
const clock = (s: number) => `${fa(Math.floor(s / 60))}:${fa(String(Math.floor(s % 60)).padStart(2, "0"))}`;
const tenth = (s: number) => Math.round(s * 10) / 10;

/** The song's loudness in BARS bars (0.06–1), from the file itself; null when this browser cannot decode it. */
async function peaksOf(src: Blob | string): Promise<number[] | null> {
	try {
		const buf = typeof src === "string" ? await (await fetch(src)).arrayBuffer() : await src.arrayBuffer();
		const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
		const ctx = new AC();
		const audio = await new Promise<AudioBuffer>((ok, fail) => {
			const p = ctx.decodeAudioData(buf, ok, fail);
			if (p && typeof p.then === "function") p.then(ok, fail);
		});
		void ctx.close();
		const data = audio.getChannelData(0);
		const step = Math.max(1, Math.floor(data.length / BARS));
		const out: number[] = [];
		for (let i = 0; i < BARS; i++) {
			let m = 0;
			for (let j = i * step; j < Math.min(data.length, (i + 1) * step); j += 32) m = Math.max(m, Math.abs(data[j]));
			out.push(m);
		}
		const top = Math.max(...out, 0.01);
		return out.map((v) => Math.max(0.06, v / top));
	} catch {
		return null;
	}
}

interface Limits {
	maxBytes: number;
	clipMin: number;
	clipMax: number;
}

/**
 * «افزودن موسیقی» (2026-12-14): pick a song, see its sound wave, drag the two handles (or the chosen
 * piece itself) to choose where it starts and ends, listen to just that piece, fade it in and out.
 * The song is uploaded once; the server cuts the piece when the card is saved, so the person who gets
 * the card downloads only that. The wave runs left to right like any music timeline.
 */
export default function MusicTrim({ music, onChange, limits }: { music: Music | null; onChange: (m: Music | null) => void; limits: Limits }) {
	const input = useRef<HTMLInputElement>(null);
	const wave = useRef<HTMLDivElement>(null);
	const player = useRef<HTMLAudioElement>(null);
	const local = useRef<string | null>(null);
	const drag = useRef<{ what: "start" | "end" | "move"; from: number; start: number; end: number } | null>(null);
	const stopAt = useRef<number | null>(null);
	const raf = useRef(0);
	const [busy, setBusy] = useState(false);
	const [problem, setProblem] = useState<string | null>(null);
	const [peaks, setPeaks] = useState<number[] | null>(null);
	const [playing, setPlaying] = useState(false);
	const [head, setHead] = useState<number | null>(null);
	const latest = useRef(music);
	latest.current = music;

	// (a song chosen before, e.g. when the card is edited: its wave from the server's copy)
	useEffect(() => {
		if (!music || peaks || local.current) return;
		let live = true;
		void peaksOf(music.url).then((p) => live && setPeaks(p));
		return () => {
			live = false;
		};
	}, [music, peaks]);
	useEffect(
		() => () => {
			cancelAnimationFrame(raf.current);
			if (local.current) URL.revokeObjectURL(local.current);
		},
		[],
	);

	const stop = () => {
		cancelAnimationFrame(raf.current);
		player.current?.pause();
		stopAt.current = null;
		setPlaying(false);
		setHead(null);
	};
	/** Plays [from, to) with the fade the card will have (only for the whole piece). */
	const playRange = (from: number, to: number, faded: boolean) => {
		const a = player.current;
		const m = latest.current;
		if (!a || !m) return;
		cancelAnimationFrame(raf.current);
		a.currentTime = from;
		a.volume = faded ? 0 : 1;
		stopAt.current = to;
		void a.play().then(
			() => setPlaying(true),
			() => setProblem("پخش نشد؛ یه بار دیگه بزن."),
		);
		const f = Math.min(FADE, (to - from) / 4);
		const tick = () => {
			const t = a.currentTime;
			if (stopAt.current === null) return;
			if (t >= to || a.ended) {
				stop();
				return;
			}
			if (faded) a.volume = Math.max(0, Math.min(1, (t - from) / f, (to - t) / f));
			setHead(t);
			raf.current = requestAnimationFrame(tick);
		};
		raf.current = requestAnimationFrame(tick);
	};

	const pick = async (file: File) => {
		setProblem(null);
		stop();
		if (file.size > limits.maxBytes) {
			setProblem(`این آهنگ خیلی بزرگه؛ حداکثر ${fa(Math.round(limits.maxBytes / (1024 * 1024)))} مگابایت.`);
			return;
		}
		setBusy(true);
		try {
			const up = await uploadMusic(file, file.name || "song");
			if (local.current) URL.revokeObjectURL(local.current);
			local.current = URL.createObjectURL(file);
			setPeaks(null);
			void peaksOf(file).then(setPeaks);
			onChange({ id: up.id, url: up.url, seconds: up.seconds, start: 0, end: Math.min(up.seconds, 30, limits.clipMax), fade: true });
		} catch (e) {
			setProblem(gameErrorMessage(e));
		} finally {
			setBusy(false);
		}
	};

	const set = (start: number, end: number) => {
		const m = latest.current;
		if (!m) return;
		onChange({ ...m, start: tenth(start), end: tenth(end) });
	};
	/** Keeps the piece inside the song and between clipMin and clipMax long (the other end follows). */
	const fit = (what: "start" | "end" | "move", start: number, end: number, total: number): [number, number] => {
		const { clipMin, clipMax } = limits;
		if (what === "move") {
			const len = end - start;
			const s = Math.max(0, Math.min(total - len, start));
			return [s, s + len];
		}
		if (what === "start") {
			const s = Math.max(0, Math.min(start, end - clipMin));
			return [s, Math.min(end, s + clipMax)];
		}
		const e = Math.min(total, Math.max(end, start + clipMin));
		return [Math.max(start, e - clipMax), e];
	};
	const timeAt = (clientX: number) => {
		const r = wave.current?.getBoundingClientRect();
		const m = latest.current;
		if (!r || !m) return 0;
		return Math.max(0, Math.min(m.seconds, ((clientX - r.left) / r.width) * m.seconds));
	};

	if (!music) {
		return (
			<div className="gmc-music gmc-music-empty">
				<button type="button" className="bd-secondary gmc-music-add" onClick={() => input.current?.click()} disabled={busy} aria-busy={busy}>
					{busy ? <Icon name="loader-circle" className="bd-spin" /> : <Icon name="music" />} {busy ? "در حال فرستادن آهنگ…" : "افزودن موسیقی"}
				</button>
				<small className="bd-muted">یه آهنگ از گوشیت انتخاب کن؛ بعد هر تیکه‌ش رو بخوای می‌بُری. فقط آهنگی که اجازهٔ استفاده‌ش رو داری.</small>
				{problem ? <Notice>{problem}</Notice> : null}
				<FilePicker input={input} onPick={(f) => void pick(f)} />
			</div>
		);
	}

	const total = music.seconds || 1;
	const pct = (t: number) => `${(t / total) * 100}%`;
	const len = music.end - music.start;
	const slider = (what: "start" | "end") => {
		const value = what === "start" ? music.start : music.end;
		return (
			<div
				role="slider"
				tabIndex={0}
				data-h={what}
				className={`gmc-trim-h gmc-trim-h-${what}`}
				style={{ left: pct(value) }}
				aria-label={what === "start" ? "شروع تیکه" : "پایان تیکه"}
				aria-valuemin={0}
				aria-valuemax={Math.round(total)}
				aria-valuenow={Math.round(value)}
				aria-valuetext={clock(value)}
				onKeyDown={(e) => {
					const d = (e.key === "ArrowRight" || e.key === "ArrowUp" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowDown" ? -1 : 0) * (e.shiftKey ? 5 : 0.5);
					if (!d) return;
					e.preventDefault();
					const [s, en] = fit(what, what === "start" ? music.start + d : music.start, what === "end" ? music.end + d : music.end, total);
					set(s, en);
				}}
			>
				<span aria-hidden="true" />
			</div>
		);
	};
	return (
		<div className="gmc-music">
			<div className="gmc-music-head">
				<Icon name="music" />
				<b>برش موسیقی</b>
				<small className="bd-muted">کل آهنگ {clock(total)}</small>
			</div>
			<div
				ref={wave}
				className="gmc-trim-wave"
				dir="ltr"
				onPointerDown={(e) => {
					const what = ((e.target as HTMLElement).closest("[data-h]")?.getAttribute("data-h") as "start" | "end" | "move" | null) ?? null;
					const t = timeAt(e.clientX);
					stop();
					// (a tap on the wave moves the nearer end there)
					const target = what ?? (Math.abs(t - music.start) < Math.abs(t - music.end) ? "start" : "end");
					if (!what) {
						const [s, en] = fit(target, target === "start" ? t : music.start, target === "end" ? t : music.end, total);
						set(s, en);
					}
					drag.current = { what: target, from: t, start: what ? music.start : target === "start" ? t : music.start, end: what ? music.end : target === "end" ? t : music.end };
					e.currentTarget.setPointerCapture?.(e.pointerId);
				}}
				onPointerMove={(e) => {
					const d = drag.current;
					if (!d) return;
					const delta = timeAt(e.clientX) - d.from;
					const [s, en] = fit(d.what, d.what === "end" ? d.start : d.start + delta, d.what === "start" ? d.end : d.end + delta, total);
					set(s, en);
				}}
				onPointerUp={() => {
					const d = drag.current;
					drag.current = null;
					const m = latest.current;
					if (!d || !m) return;
					// (let them hear where it now starts / ends)
					if (d.what === "end") playRange(Math.max(m.start, m.end - 2.5), m.end, false);
					else playRange(m.start, Math.min(m.end, m.start + 2.5), false);
				}}
				onPointerCancel={() => (drag.current = null)}
			>
				<div className="gmc-trim-bars" aria-hidden="true">
					{(peaks ?? Array.from({ length: BARS }, (_, i) => 0.25 + 0.2 * Math.abs(Math.sin(i * 0.7)))).map((h, i) => {
						const t = ((i + 0.5) / BARS) * total;
						return <i key={i} style={{ "--h": h } as React.CSSProperties} data-in={(t >= music.start && t <= music.end) || undefined} />;
					})}
				</div>
				<div className="gmc-trim-sel" data-h="move" style={{ left: pct(music.start), width: pct(len) }} aria-hidden="true" />
				{slider("start")}
				{slider("end")}
				{head !== null ? <span className="gmc-trim-playhead" style={{ left: pct(head) }} aria-hidden="true" /> : null}
			</div>
			<p className="gmc-trim-times" aria-live="polite">
				از <b><bdi>{clock(music.start)}</bdi></b> تا <b><bdi>{clock(music.end)}</bdi></b>، {fa(Math.round(len))} ثانیه
			</p>
			<small className="bd-muted">دسته‌ها رو بکش، یا خودِ تیکه رو جابه‌جا کن. بین {fa(limits.clipMin)} ثانیه تا {fa(Math.round(limits.clipMax / 60))} دقیقه.</small>
			<div className="gmc-rec-row">
				<button type="button" className="bd-action gmc-trim-play" onClick={() => (playing ? stop() : playRange(music.start, music.end, music.fade))}>
					<Icon name={playing ? "pause" : "play"} /> {playing ? "توقف" : "پخش این تیکه"}
				</button>
				<button type="button" role="switch" aria-checked={music.fade} className="gmq-chip gmc-trim-fade" onClick={() => onChange({ ...music, fade: !music.fade })}>
					{music.fade ? "✓ " : ""}محو شدن اول و آخر
				</button>
			</div>
			<div className="gmc-rec-row">
				<button type="button" className="bd-text-btn" onClick={() => input.current?.click()} disabled={busy}>
					{busy ? <Icon name="loader-circle" className="bd-spin" /> : <Icon name="refresh-cw" />} آهنگ دیگه
				</button>
				<button
					type="button"
					className="bd-text-btn"
					onClick={() => {
						stop();
						onChange(null);
						setPeaks(null);
					}}
				>
					<Icon name="trash-2" /> حذف موسیقی
				</button>
			</div>
			{problem ? <Notice>{problem}</Notice> : null}
			<audio ref={player} src={local.current ?? music.url} preload="auto" onEnded={stop} />
			<FilePicker input={input} onPick={(f) => void pick(f)} />
		</div>
	);
}

function FilePicker({ input, onPick }: { input: React.RefObject<HTMLInputElement>; onPick: (f: File) => void }) {
	return (
		<input
			ref={input}
			type="file"
			accept="audio/*,.mp3,.m4a,.aac,.ogg,.wav,.flac"
			hidden
			onChange={(e) => {
				const f = e.target.files?.[0];
				e.target.value = "";
				if (f) onPick(f);
			}}
		/>
	);
}

/** Where each sound plays as the server will keep it (cards._sound): voice at the end and music during
 * the steps by default; together, never at the same place; a voice-built card keeps its voice at the end. */
export function placeSounds(hasVoice: boolean, hasMusic: boolean, voiceFixed: boolean, want: CardSound, moved?: "voice" | "music"): CardSound {
	let voice_at: SoundAt = voiceFixed ? "end" : (want.voice_at ?? "end");
	let music_at: SoundAt = want.music_at ?? (hasVoice && voice_at === "steps" ? "end" : "steps");
	const other = (x: SoundAt): SoundAt => (x === "steps" ? "end" : "steps");
	if (hasVoice && hasMusic && voice_at === music_at) {
		if (moved === "music" && !voiceFixed) voice_at = other(music_at);
		else music_at = other(voice_at);
	}
	return { ...(hasVoice ? { voice_at } : {}), ...(hasMusic ? { music_at } : {}) };
}

const PLACES: { id: SoundAt; label: string }[] = [
	{ id: "steps", label: "موقع باز کردن و مراحل" },
	{ id: "end", label: "آخر کارت" },
];

/** «کِی پخش بشه؟»: for the voice and the music, during the opening and the steps or at the end. */
export function SoundPlaces({ hasVoice, hasMusic, voiceFixed, value, onChange }: { hasVoice: boolean; hasMusic: boolean; voiceFixed: boolean; value: CardSound; onChange: (s: CardSound) => void }) {
	if (!hasVoice && !hasMusic) return null;
	const now = placeSounds(hasVoice, hasMusic, voiceFixed, value);
	const row = (which: "voice" | "music", label: string) => {
		const at = which === "voice" ? now.voice_at : now.music_at;
		if (which === "voice" && voiceFixed)
			return (
				<p className="gmc-place-fixed">
					<b>{label}:</b> آخر کارت <small className="bd-muted">(این قالب با صدای تو تموم می‌شه)</small>
				</p>
			);
		return (
			<div className="gmc-place-row" role="radiogroup" aria-label={`${label} کِی پخش بشه`}>
				<b>{label}</b>
				<div className="gmq-options">
					{PLACES.map((p) => (
						<button
							key={p.id}
							type="button"
							role="radio"
							aria-checked={at === p.id}
							className="gmq-chip"
							onClick={() => onChange(placeSounds(hasVoice, hasMusic, voiceFixed, { ...now, [which === "voice" ? "voice_at" : "music_at"]: p.id }, which))}
						>
							{p.label}
						</button>
					))}
				</div>
			</div>
		);
	};
	return (
		<fieldset className="gmq-field gmc-places">
			<legend>کِی پخش بشه؟</legend>
			{hasVoice ? row("voice", "صدای تو") : null}
			{hasMusic ? row("music", "موسیقی") : null}
			{hasVoice && hasMusic ? <small className="bd-muted">هر کدوم یه جا: یکی موقع باز کردن، اون یکی آخر کارت.</small> : null}
			{!hasVoice && hasMusic ? <small className="bd-muted">موقع باز کردن یعنی از لحظهٔ باز کردن آروم پخش می‌شه و تکرار می‌شه.</small> : null}
		</fieldset>
	);
}
