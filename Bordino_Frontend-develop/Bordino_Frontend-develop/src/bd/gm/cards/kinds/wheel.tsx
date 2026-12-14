"use client";

import { useEffect, useRef, useState } from "react";

import Icon from "../../../Icon";
import { fa } from "../../../format";
import { lenOf } from "../api";
import { reduced, useLater, useSfx } from "../openings/kit";
import { type KindProps, KindEnd, Letter, VoicePlay } from "./common";

const CABIN = ["#f4b63f", "#e5484d", "#3fb47a", "#4c8ee8", "#ec6fb0", "#8f6ee8", "#f08a3c"];

/**
 * «چرخ‌وفلک عشق»: a fairground wheel of the photos. They board it, drag it round (it also turns by itself),
 * and open the cabins in any order: each is a photo with a note on its back; one holds the voice. Once every
 * cabin has been opened, the letter. The cabins hang upright whatever the wheel's angle.
 */
export function Wheel({ card, mode, end, again }: KindProps) {
	const demo = mode === "demo";
	const seats: ({ kind: "photo"; i: number } | { kind: "voice" })[] = [...card.photos.map((_, i) => ({ kind: "photo" as const, i })), ...(card.voice ? [{ kind: "voice" as const }] : [])];
	const n = Math.max(1, seats.length);
	const [boarded, setBoarded] = useState(demo);
	const [seat, setSeat] = useState<number | null>(null);
	const [back, setBack] = useState(false);
	const [seen, setSeen] = useState<number[]>([]);
	const [done, setDone] = useState(false);
	const wheel = useRef<HTMLDivElement>(null);
	const angle = useRef(0);
	const drag = useRef<{ from: number; at: number; moved: boolean } | null>(null);
	const dragged = useRef(false);
	const play = useSfx(demo);
	const later = useLater();
	const spin = (deg: number) => {
		angle.current = ((deg % 360) + 360) % 360;
		wheel.current?.style.setProperty("--rot", `${angle.current}deg`);
	};
	// turns slowly by itself while nobody holds it and no cabin is open
	useEffect(() => {
		if (reduced()) return;
		let raf = 0;
		let last = performance.now();
		const tick = (t: number) => {
			const dt = Math.min(64, t - last);
			last = t;
			if (!drag.current && seat === null) spin(angle.current + dt * 0.012);
			raf = requestAnimationFrame(tick);
		};
		raf = requestAnimationFrame(tick);
		return () => cancelAnimationFrame(raf);
	}, [seat]);
	useEffect(() => {
		if (!demo) return;
		later(1800, () => setSeat(0));
		later(3000, () => setBack(true));
		later(5400, again);
	}, [demo, later, again]);
	const at = (e: React.PointerEvent) => {
		const r = wheel.current?.getBoundingClientRect();
		if (!r) return 0;
		return (Math.atan2(e.clientY - (r.top + r.height / 2), e.clientX - (r.left + r.width / 2)) * 180) / Math.PI;
	};
	const open = (k: number) => {
		if (!boarded || dragged.current) return;
		setSeat(k);
		setBack(false);
		play(seats[k]?.kind === "voice" ? "chime" : "pop");
	};
	const shut = () => {
		if (seat === null) return;
		const all = seen.includes(seat) ? seen : [...seen, seat];
		setSeen(all);
		setSeat(null);
		play("whoosh");
	};
	const opened = seat !== null ? seats[seat] : null;
	const photo = opened?.kind === "photo" ? card.photos[opened.i] : null;
	const everyone = seen.length >= seats.length;
	return (
		<div className="gmx-wheel" data-boarded={boarded || undefined}>
			<p className="gmx-wheel-title" data-len={lenOf(card.title, 34, 70)}>{card.title}</p>
			<div
				className="gmx-wheel-stage"
				ref={wheel}
				style={{ "--n": n } as React.CSSProperties}
				onPointerDown={(e) => {
					if (!boarded || seat !== null) return;
					drag.current = { from: at(e), at: angle.current, moved: false };
					dragged.current = false;
				}}
				onPointerMove={(e) => {
					const d = drag.current;
					if (!d) return;
					let delta = at(e) - d.from;
					if (delta > 180) delta -= 360;
					if (delta < -180) delta += 360;
					if (Math.abs(delta) > 4 && !d.moved) {
						d.moved = true;
						(e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
						play("tick");
					}
					if (d.moved) spin(d.at + delta);
				}}
				onPointerUp={() => {
					dragged.current = !!drag.current?.moved;
					drag.current = null;
					window.setTimeout(() => (dragged.current = false), 0);
				}}
				onPointerCancel={() => {
					drag.current = null;
				}}
			>
				<svg className="gmx-wheel-frame" viewBox="-100 -100 200 200" aria-hidden="true">
					<g className="gmx-wheel-spin">
						<circle r="86" className="gmx-rim" />
						<circle r="74" className="gmx-rim gmx-rim-in" />
						{Array.from({ length: n * 2 }, (_, k) => {
							const a = (k * Math.PI) / n;
							return <line key={k} x1="0" y1="0" x2={Math.cos(a) * 86} y2={Math.sin(a) * 86} className="gmx-spoke" />;
						})}
						{Array.from({ length: n * 4 }, (_, k) => {
							const a = (k * Math.PI) / (n * 2);
							return <circle key={k} cx={Math.cos(a) * 86} cy={Math.sin(a) * 86} r="2.6" className="gmx-bulb" style={{ animationDelay: `${(k % 4) * 0.25}s` }} />;
						})}
					</g>
					<line x1="0" y1="0" x2="-46" y2="98" className="gmx-leg" />
					<line x1="0" y1="0" x2="46" y2="98" className="gmx-leg" />
					<circle r="12" className="gmx-hub" />
					<text className="gmx-hub-heart" y="5">
						♥
					</text>
				</svg>
				{seats.map((s, k) => (
					<button
						key={k}
						type="button"
						className="gmx-cabin"
						style={{ "--k": k, "--c": CABIN[k % CABIN.length] } as React.CSSProperties}
						data-seen={seen.includes(k) || undefined}
						onClick={() => open(k)}
						tabIndex={boarded && !demo ? 0 : -1}
						aria-label={s.kind === "voice" ? "کابین صدا" : `کابین ${fa(k + 1)}${seen.includes(k) ? " (دیدی)" : ""}`}
					>
						<span className="gmx-cabin-roof" aria-hidden="true" />
						<span className="gmx-cabin-window">
							{/* (2026-12-14) the photo is the cabin's glass: clipped inside its frame, never over it */}
							<span className="gmx-cabin-glass">
								{s.kind === "voice" ? <span className="gmx-cabin-mic">🎙️</span> : <img src={card.photos[s.i].url} alt="" loading="lazy" draggable={false} />}
							</span>
						</span>
						{seen.includes(k) ? (
							<span className="gmx-cabin-seen" aria-hidden="true">
								✓
							</span>
						) : null}
					</button>
				))}
			</div>
			{!boarded ? (
				<div className="gmx-wheel-board">
					<p>
						برای <b>{card.to}</b>
					</p>
					<button
						type="button"
						className="bd-action"
						onClick={() => {
							setBoarded(true);
							play("chime");
						}}
					>
						سوار شو 🎡
					</button>
				</div>
			) : !done ? (
				<div className="gmx-wheel-hint">
					<p className="gmc-hint">
						{everyone ? "همهٔ کابین‌ها رو دیدی 💕" : `چرخ رو بچرخون و روی هر کابین بزن · ${fa(seen.length)} از ${fa(seats.length)}`}
					</p>
					{!demo && (everyone || seen.length >= 1) ? (
						<button type="button" className={everyone ? "bd-action" : "bd-text-btn"} onClick={() => setDone(true)}>
							{everyone ? "حالا نامه‌م" : "برو سراغ نامه"} <Icon name="arrow-left" />
						</button>
					) : null}
				</div>
			) : null}
			{done ? (
				<div className="gmx-wheel-done">
					<KindEnd card={card} end={end} again={again}>
						<Letter card={card} />
					</KindEnd>
				</div>
			) : null}
			{opened ? (
				<div className="gmx-seat" role="dialog" aria-modal="true" aria-label={opened.kind === "voice" ? "کابین صدا" : `کابین ${fa((seat ?? 0) + 1)}`} onKeyDown={(e) => e.key === "Escape" && shut()}>
					{photo ? (
						<button type="button" className="gmx-flip" data-back={back || undefined} onClick={() => setBack((b) => !b)} aria-label={back ? "روی عکس" : "پشت عکس رو بخون"}>
							<span className="gmx-flip-front">
								<img src={photo.url} alt={photo.caption || ""} />
							</span>
							<span className="gmx-flip-back">
								<small>پشت عکس</small>
								<span data-len={lenOf(photo.caption, 60, 160)}>{photo.caption || "…"}</span>
								{card.from ? <em>{card.from}</em> : null}
							</span>
						</button>
					) : (
						<div className="gmx-seat-voice">
							<p>یه صدا برات توی این کابین گذاشتم</p>
							<VoicePlay card={card} autoplay={!demo} label={card.voice_label} />
						</div>
					)}
					{photo ? <p className="gmc-hint">{back ? "دوباره بزن تا عکس رو ببینی" : "روی عکس بزن تا پشتش رو بخونی"}</p> : null}
					<button type="button" className="bd-secondary" onClick={shut} autoFocus={!demo}>
						<Icon name="arrow-right" /> برگرد به چرخ
					</button>
				</div>
			) : null}
		</div>
	);
}
