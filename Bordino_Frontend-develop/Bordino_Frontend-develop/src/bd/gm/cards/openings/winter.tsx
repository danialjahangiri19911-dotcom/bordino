"use client";

import { type PointerEvent, useEffect, useRef, useState } from "react";

import { fa } from "../../../format";
import { Art, Burst, Hearts, type OpeningProps, OpeningFrame, hasArt, pair, reduced, useAuto, useFinish, useLater, useSfx } from "./kit";

/** دارواش: drag the sprig over the two penguins; they look up, come together and kiss. */
export function MistletoeOpening({ card, auto, onOpen }: OpeningProps) {
	const START = { x: 20, y: 16 };
	const TARGET = { x: 50, y: 13 };
	const [pos, setPos] = useState(START);
	const [dragging, setDragging] = useState(false);
	const [phase, setPhase] = useState(0); // 0 apart · 1 looking up · 2 together · 3 kissing
	const stage = useRef<HTMLDivElement>(null);
	const from = useRef({ x: 0, y: 0, moved: 0 });
	const finish = useFinish(onOpen);
	const later = useLater();
	const play = useSfx(auto);
	const placed = useRef(false);
	const place = () => {
		if (placed.current) return;
		placed.current = true;
		setDragging(false);
		setPos(TARGET);
		setPhase(1);
		play("squeak");
		later(800, () => {
			setPhase(2);
			play("rustle");
		});
		later(1700, () => {
			setPhase(3);
			play("kiss");
			play("chime", 250);
		});
		finish(3600);
	};
	useAuto(auto, place);
	const move = (e: PointerEvent) => {
		const r = stage.current?.getBoundingClientRect();
		if (!r || !dragging) return;
		from.current.moved += Math.abs(e.movementX) + Math.abs(e.movementY);
		setPos({ x: Math.min(92, Math.max(8, ((e.clientX - r.left) / r.width) * 100)), y: Math.min(70, Math.max(6, ((e.clientY - r.top) / r.height) * 100)) });
	};
	const drop = () => {
		if (!dragging) return;
		setDragging(false);
		const near = Math.hypot(pos.x - TARGET.x, pos.y - TARGET.y) < 20;
		if (from.current.moved < 8 || near) place();
		else setPos(START);
	};
	return (
		<OpeningFrame card={card} hint={phase ? "😍" : "دارواش رو بکش بالای سرشون"} className="gmc-o-mistletoe">
			<div className="gmc-stage" ref={stage} data-phase={phase}>
				<span className="gmc-ice" aria-hidden="true" />
				{phase < 3 ? (
					<>
						<span className="gmc-mt-p gmc-mt-a">
							<Art code="P1" size="calc(var(--s) * .34)" />
							{phase === 1 ? <b className="gmc-bang">!</b> : null}
						</span>
						<span className="gmc-mt-p gmc-mt-b">
							<Art code="P2" size="calc(var(--s) * .34)" />
							{phase === 1 ? <b className="gmc-bang">!</b> : null}
						</span>
					</>
				) : (
					<span className="gmc-mt-kiss">
						<Art code="P3" size="calc(var(--s) * .62)" />
						<Hearts />
					</span>
				)}
				<button
					type="button"
					className="gmc-sprig"
					data-drag={dragging || undefined}
					style={{ left: `${pos.x}%`, top: `${pos.y}%` }}
					aria-label="دارواش؛ ببرش بالای سرشون"
					onPointerDown={(e) => {
						if (phase) return;
						e.currentTarget.setPointerCapture(e.pointerId);
						from.current = { x: e.clientX, y: e.clientY, moved: 0 };
						setDragging(true);
						play("rustle");
					}}
					onPointerMove={move}
					onPointerUp={drop}
					onPointerCancel={() => {
						setDragging(false);
						if (!placed.current) setPos(START);
					}}
					onClick={(e) => {
						// a click with no pointer before it (a screen reader, a test): place it
						if (e.detail === 0) place();
					}}
					onKeyDown={(e) => {
						if (e.key === "Enter" || e.key === " ") {
							e.preventDefault();
							place();
						}
					}}
				>
					<span className="gmc-sprig-string" aria-hidden="true" />
					<Art code="M1" size="calc(var(--s) * .3)" />
				</button>
				{phase === 0 ? <span className="gmc-nudge" aria-hidden="true">›››</span> : null}
			</div>
		</OpeningFrame>
	);
}

type Flake = { x: number; y: number; vx: number; vy: number; r: number };

/** گوی برفی: swirl the snow with a finger until the globe lights up. */
export function SnowGlobeOpening({ card, auto, onOpen }: OpeningProps) {
	const NEED = 1500;
	const canvas = useRef<HTMLCanvasElement>(null);
	const swirl = useRef(0);
	const energy = useRef(0);
	const [done, setDone] = useState(false);
	const [progress, setProgress] = useState(0);
	const finish = useFinish(onOpen);
	const play = useSfx(auto);
	const lastSound = useRef(0);
	const opened = useRef(false);
	const add = (amount: number) => {
		if (opened.current) return;
		energy.current += amount;
		swirl.current = Math.min(0.16, swirl.current + amount / 4000);
		setProgress(Math.min(1, energy.current / NEED));
		const now = Date.now();
		if (now - lastSound.current > 700) {
			lastSound.current = now;
			play("snow");
		}
		if (energy.current >= NEED) {
			opened.current = true;
			setDone(true);
			play("chime", 200);
			play("sparkle", 500);
			finish(2600);
		}
	};
	useAuto(auto, () => add(330), 5, 420, 900);
	useEffect(() => {
		const c = canvas.current;
		const ctx = c?.getContext("2d");
		if (!c || !ctx) return;
		const size = c.getBoundingClientRect().width || 200;
		const dpr = Math.min(2, window.devicePixelRatio || 1);
		c.width = c.height = Math.round(size * dpr);
		ctx.scale(dpr, dpr);
		const R = size / 2;
		const flakes: Flake[] = Array.from({ length: 80 }, () => {
			const a = Math.random() * Math.PI;
			const d = Math.random() * R * 0.85;
			return { x: R + Math.cos(a) * d * 0.9, y: R + Math.sin(a) * d, vx: 0, vy: 0, r: 1 + Math.random() * 2.2 };
		});
		let raf = 0;
		const still = reduced();
		const tick = () => {
			ctx.clearRect(0, 0, size, size);
			ctx.fillStyle = "rgba(255,255,255,.92)";
			const w = swirl.current;
			for (const f of flakes) {
				const dx = f.x - R;
				const dy = f.y - R;
				const d = Math.hypot(dx, dy) || 1;
				if (!still) {
					f.vx += (-dy / d) * w * 2.2 + (Math.random() - 0.5) * w;
					f.vy += (dx / d) * w * 2.2 - w * 0.8 + 0.012;
					f.vx *= 0.94;
					f.vy *= 0.94;
					f.x += f.vx;
					f.y += f.vy;
					const nd = Math.hypot(f.x - R, f.y - R);
					if (nd > R - 6) {
						f.x = R + ((f.x - R) / nd) * (R - 6);
						f.y = R + ((f.y - R) / nd) * (R - 6);
						f.vx *= -0.3;
						f.vy *= -0.3;
					}
				}
				ctx.beginPath();
				ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
				ctx.fill();
			}
			swirl.current *= 0.985;
			raf = requestAnimationFrame(tick);
		};
		tick();
		return () => cancelAnimationFrame(raf);
	}, []);
	const last = useRef<{ x: number; y: number } | null>(null);
	return (
		<OpeningFrame card={card} hint={done ? "✨" : progress > 0 ? "بازم بچرخون!" : "با انگشت برفش رو بچرخون"} className="gmc-o-globe">
			<div className="gmc-globe-wrap" data-done={done || undefined} data-art={hasArt("S1") || undefined}>
				<div
					className="gmc-globe"
					role="button"
					tabIndex={0}
					aria-label={`گوی برفی؛ برفش رو بچرخون (${fa(Math.round(progress * 100))}٪)`}
					onPointerDown={(e) => {
						e.currentTarget.setPointerCapture(e.pointerId);
						last.current = { x: e.clientX, y: e.clientY };
						add(120);
					}}
					onPointerMove={(e) => {
						if (!last.current) return;
						add(Math.hypot(e.clientX - last.current.x, e.clientY - last.current.y));
						last.current = { x: e.clientX, y: e.clientY };
					}}
					onPointerUp={() => {
						last.current = null;
					}}
					onKeyDown={(e) => {
						if (e.key === "Enter" || e.key === " ") {
							e.preventDefault();
							add(400);
						}
					}}
				>
					<span className="gmc-globe-scene" aria-hidden="true">
						{hasArt("S1") ? <Art code="S1" size="100%" /> : <span className="gmc-globe-standin">👫</span>}
					</span>
					<canvas ref={canvas} aria-hidden="true" />
					<span className="gmc-globe-glass" aria-hidden="true" />
				</div>
				<div className="gmc-globe-base" data-art={hasArt("S2") || undefined} aria-hidden="true">
					{hasArt("S2") ? <Art code="S2" size="100%" /> : null}
					<span className="gmc-plate">{pair(card)}</span>
				</div>
				{done ? <Burst n={20} kind="spark" spread={160} /> : null}
			</div>
		</OpeningFrame>
	);
}

/** آدم‌برفی: each tap builds a part of the snowman; then it waves. */
export function SnowmanOpening({ card, auto, onOpen }: OpeningProps) {
	const [step, setStep] = useState(0); // 0 snowball · 1 rolled big · 2 middle · 3 head · 4 dressed
	const finish = useFinish(onOpen);
	const later = useLater();
	const play = useSfx(auto);
	const tap = () =>
		setStep((n) => {
			if (n >= 3) return n;
			play(n === 0 ? "crunch" : "boing");
			if (n + 1 === 3)
				later(700, () => {
					setStep(4);
					play("pop");
					play("tada", 250);
				});
			if (n + 1 === 3) finish(3200);
			return n + 1;
		});
	useAuto(auto, tap, 3, 750, 900);
	const hints = ["گلوله برفی رو بزن", "بازم بزن!", "یکی دیگه!", "آفرین!", "☃️"];
	return (
		<OpeningFrame card={card} hint={hints[step]} className="gmc-o-snowman">
			<button type="button" className="gmc-stage gmc-snow-stage" data-step={step} data-art={hasArt("S4") || undefined} onClick={tap} aria-label={step < 3 ? `آدم‌برفی بساز؛ ${fa(3 - step)} ضربهٔ دیگر` : "آدم‌برفی ساخته شد"}>
				<span className="gmc-ice" aria-hidden="true" />
				<Art code="S5" size="calc(var(--s) * .2)" className="gmc-tree gmc-tree-a" />
				<Art code="S5" size="calc(var(--s) * .16)" className="gmc-tree gmc-tree-b" />
				{step === 4 && hasArt("S3") ? (
					<Art code="S3" size="calc(var(--s) * .62)" className="gmc-snowman-art" />
				) : (
					<span className="gmc-snowman" aria-hidden="true">
						<i className="gmc-ball gmc-ball-1" />
						<i className="gmc-ball gmc-ball-2" />
						<i className="gmc-ball gmc-ball-3">
							<i className="gmc-sm-eye" />
							<i className="gmc-sm-eye" />
							<i className="gmc-sm-nose" />
							<i className="gmc-sm-smile" />
							<i className="gmc-sm-hat" />
						</i>
						<i className="gmc-sm-scarf" />
						<i className="gmc-sm-arm gmc-sm-arm-a" />
						<i className="gmc-sm-arm gmc-sm-arm-b" />
					</span>
				)}
				{step === 0 ? <span className="gmc-nudge gmc-nudge-snow" aria-hidden="true">›››</span> : null}
				{step === 4 ? <Burst n={14} kind="puff" spread={110} /> : null}
			</button>
		</OpeningFrame>
	);
}

/** بیدارباش پنگوئن: tap the sleeping penguin a few times until she wakes up. */
export function WakeupOpening({ card, auto, onOpen }: OpeningProps) {
	const NEED = 4;
	const [taps, setTaps] = useState(0);
	const finish = useFinish(onOpen);
	const play = useSfx(auto);
	const tap = () =>
		setTaps((n) => {
			if (n >= NEED) return n;
			if (n + 1 === NEED) {
				play("yawn");
				play("boing", 650);
				play("chime", 900);
				finish(3000);
			} else play(n % 2 ? "rustle" : "squeak");
			return n + 1;
		});
	useAuto(auto, tap, NEED, 550, 900);
	const awake = taps >= NEED;
	return (
		<OpeningFrame card={card} hint={awake ? "صبح بخیر! ☀️" : taps ? `بازم! ${fa(NEED - taps)} بار دیگه` : "چند بار بزن تا بیدار شه"} className="gmc-o-wakeup">
			<div className="gmc-stage">
				<span className="gmc-ice" aria-hidden="true" />
				<span className="gmc-wk-a" data-taps={taps} aria-hidden="true">
					<Art code="P1" size="calc(var(--s) * .32)" />
				</span>
				<button type="button" className="gmc-wk-b" data-awake={awake || undefined} key={taps} onClick={tap} aria-label={awake ? "بیدار شد" : `پنگوئن خوابیده؛ ${fa(NEED - taps)} ضربهٔ دیگر`}>
					{awake ? <Art code="P5" size="calc(var(--s) * .36)" /> : <Art code="P4" size="calc(var(--s) * .42)" />}
					{!awake ? (
						<span className="gmc-zzz" aria-hidden="true">
							<i>z</i>
							<i>z</i>
							<i>Z</i>
						</span>
					) : (
						<Hearts n={6} />
					)}
				</button>
			</div>
		</OpeningFrame>
	);
}

/** پنگوئن‌های عاشق: the curtains open on the two penguins with your names and a bouquet. */
export function PenguinsOpening({ card, auto, onOpen }: OpeningProps) {
	const [open, setOpen] = useState(false);
	const finish = useFinish(onOpen);
	const play = useSfx(auto);
	const go = () => {
		if (open) return;
		setOpen(true);
		play("whoosh");
		play("tada", 700);
		finish(3200);
	};
	useAuto(auto, go);
	return (
		<OpeningFrame card={card} hint={open ? "💕" : "پرده رو کنار بزن"} className="gmc-o-penguins">
			<div className="gmc-stage gmc-theatre" data-open={open || undefined}>
				<span className="gmc-bunting" aria-hidden="true">
					{Array.from({ length: 9 }, (_, i) => (
						<i key={i} data-c={i % 3} />
					))}
				</span>
				<span className="gmc-ice" aria-hidden="true" />
				<span className="gmc-pg-tags" aria-hidden="true">
					{card.from ? <b>{card.from}</b> : null}
					<b>{card.to}</b>
				</span>
				<span className="gmc-pg-pair" aria-hidden="true">
					<Art code="P6" size="calc(var(--s) * .62)" />
				</span>
				{open ? <Hearts n={9} /> : null}
				<button type="button" className="gmc-curtains" onClick={go} aria-label="کنار زدن پرده" disabled={open}>
					<span className="gmc-curtain gmc-curtain-a" aria-hidden="true" />
					<span className="gmc-curtain gmc-curtain-b" aria-hidden="true" />
				</button>
				<span className="gmc-valance" aria-hidden="true" />
			</div>
			<p className="gmc-sr" aria-live="polite">
				{open ? `${pair(card)}` : ""}
			</p>
		</OpeningFrame>
	);
}

