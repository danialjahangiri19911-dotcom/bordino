"use client";

import { type CSSProperties, useEffect, useRef, useState } from "react";

import { fa } from "../../../format";
import { type CardView, lenOf } from "../api";
import { Art, Burst, Confetti, type OpeningProps, OpeningFrame, hasArt, useAuto, useFinish, useLater, useSfx } from "./kit";

/** The card's first photo as a polaroid (or its greeting on paper when it has none). */
function FirstPhoto({ card, className = "" }: { card: CardView; className?: string }) {
	const p = card.photos[0];
	return (
		<figure className={`gmc-first ${className}`}>
			{p ? <img src={p.url} alt="" /> : <span className="gmc-first-text" data-len={lenOf(card.title, 34, 70)}>{card.title}</span>}
			<figcaption data-len={lenOf(p?.caption || card.to, 30, 55)}>{p?.caption || card.to}</figcaption>
		</figure>
	);
}

/** A gold round frame on a stick: the first photo inside it (or the card's title), its caption on a ribbon. */
function CakeTopper({ card }: { card: CardView }) {
	const p = card.photos[0];
	const caption = p?.caption || card.to;
	return (
		<span className="gmc-rc-topper">
			<span className="gmc-rc-frame">
				{p ? <img src={p.url} alt="" /> : <span className="gmc-rc-text" data-len={lenOf(card.title, 34, 70)}>{card.title}</span>}
			</span>
			<span className="gmc-rc-ribbon" data-len={lenOf(caption, 18, 40)}>
				{caption}
			</span>
			<span className="gmc-rc-stick" />
		</span>
	);
}

function Candles({ n, out = [], onBlow, small = false }: { n: number; out?: boolean[]; onBlow?: (i: number) => void; small?: boolean }) {
	return (
		<span className="gmc-candles" data-small={small || undefined}>
			{Array.from({ length: n }, (_, i) =>
				onBlow ? (
					<button key={i} type="button" className="gmc-candle" data-out={out[i] || undefined} onClick={() => onBlow(i)} aria-label={`شمع ${fa(i + 1)}${out[i] ? "، خاموش شد" : ""}`} disabled={out[i]}>
						<span className="gmc-flame" aria-hidden="true" />
						<span className="gmc-smoke" aria-hidden="true" />
					</button>
				) : (
					<span key={i} className="gmc-candle" aria-hidden="true">
						<span className="gmc-flame" />
					</span>
				),
			)}
		</span>
	);
}

/** کیک گل رز: one tap, confetti, and the first photo rises out of the cake. */
export function RoseCakeOpening({ card, auto, onOpen }: OpeningProps) {
	const [open, setOpen] = useState(false);
	const finish = useFinish(onOpen);
	const play = useSfx(auto);
	const go = () => {
		if (open) return;
		setOpen(true);
		play("pop");
		play("sparkle", 150);
		play("chime", 900);
		finish(3600);
	};
	useAuto(auto, go);
	return (
		<OpeningFrame card={card} hint={open ? "🌹" : "روی کیک بزن"} className="gmc-o-rosecake">
			<button type="button" className="gmc-stage gmc-rc" data-open={open || undefined} data-art={hasArt("C1") || undefined} onClick={go} aria-label="باز کردن کیک" disabled={open}>
				<span className="gmc-pill" aria-hidden="true">باز کن</span>
				<span className="gmc-rc-cake" aria-hidden="true">
					{/* (2026-12-14) the first photo is the cake's topper: a gold frame on a stick that rises out of the top */}
					<CakeTopper card={card} />
					<Candles n={2} small />
					<Art code="C1" size="calc(var(--s) * .72)" />
				</span>
			</button>
			{open ? <Confetti n={44} /> : null}
		</OpeningFrame>
	);
}

/** عکس فوری: press the button, the flash goes off and the first photo comes out and develops. */
export function CameraOpening({ card, auto, onOpen }: OpeningProps) {
	const [shot, setShot] = useState(false);
	const finish = useFinish(onOpen);
	const play = useSfx(auto);
	const go = () => {
		if (shot) return;
		setShot(true);
		play("shutter");
		play("whir", 350);
		play("chime", 2600);
		finish(4200);
	};
	useAuto(auto, go);
	return (
		<OpeningFrame card={card} hint={shot ? "📸" : "بزن تا عکس بگیره"} className="gmc-o-camera">
			<button type="button" className="gmc-stage gmc-cam-stage" data-shot={shot || undefined} data-art={hasArt("K1") || undefined} onClick={go} aria-label="گرفتن عکس" disabled={shot}>
				<FirstPhoto card={card} className="gmc-cam-photo" />
				{hasArt("K1") ? (
					<Art code="K1" size="calc(var(--s) * .66)" className="gmc-cam-art" />
				) : (
					<span className="gmc-cam" aria-hidden="true">
						<i className="gmc-cam-top" />
						<i className="gmc-cam-flash" />
						<i className="gmc-cam-btn" />
						<i className="gmc-cam-lens" />
						<i className="gmc-cam-heart">♥</i>
						<i className="gmc-cam-slot" />
					</span>
				)}
				<span className="gmc-flashlight" aria-hidden="true" />
			</button>
		</OpeningFrame>
	);
}

/** جعبهٔ شگفتانه: the box with their name shakes, opens, and light comes out. */
export function SurpriseOpening({ card, auto, onOpen }: OpeningProps) {
	const [phase, setPhase] = useState(0); // 0 closed · 1 shaking · 2 open
	const finish = useFinish(onOpen);
	const later = useLater();
	const play = useSfx(auto);
	const go = () => {
		if (phase) return;
		setPhase(1);
		play("shake");
		later(650, () => {
			setPhase(2);
			play("rip");
			play("sparkle", 200);
			play("chime", 500);
		});
		finish(3400);
	};
	useAuto(auto, go);
	return (
		<OpeningFrame card={card} hint={phase === 2 ? "👋" : "جعبه رو باز کن"} className="gmc-o-surprise">
			<button type="button" className="gmc-stage gmc-sb" data-phase={phase} onClick={go} aria-label="باز کردن جعبه" disabled={phase > 0}>
				<span className="gmc-sb-glow" aria-hidden="true" />
				<span className="gmc-sb-box" aria-hidden="true">
					{hasArt("B1") ? <Art code={phase === 2 ? "B2" : "B1"} size="calc(var(--s) * .62)" /> : <CssBox open={phase === 2} />}
				</span>
				<span className="gmc-sb-tag" aria-hidden="true">
					برای {card.to}…
				</span>
				{phase === 2 ? (
					<>
						<b className="gmc-sb-hello" aria-hidden="true">
							سلام {card.to}! 👋
						</b>
						<Burst n={22} kind="spark" spread={170} />
					</>
				) : null}
			</button>
		</OpeningFrame>
	);
}

function CssBox({ open }: { open: boolean }) {
	return (
		<span className="gmc-cbox" data-open={open || undefined}>
			<i className="gmc-cbox-back" />
			<i className="gmc-cbox-flap gmc-cbox-fl" />
			<i className="gmc-cbox-flap gmc-cbox-fr" />
			<i className="gmc-cbox-front" />
			<i className="gmc-cbox-tape" />
		</span>
	);
}

/** جعبهٔ کادو: three taps; the box shakes, then the lid and its bow fly off. */
export function GiftOpening({ card, auto, onOpen }: OpeningProps) {
	const [taps, setTaps] = useState(0);
	const finish = useFinish(onOpen);
	const play = useSfx(auto);
	const tap = () =>
		setTaps((n) => {
			if (n >= 3) return n;
			if (n + 1 === 3) {
				play("pop");
				play("tada", 200);
				finish(2400);
			} else play("shake");
			return n + 1;
		});
	useAuto(auto, tap, 3, 700);
	const left = 3 - taps;
	const art = hasArt("G1") && hasArt("G2");
	return (
		<OpeningFrame card={card} hint={left > 0 && left < 3 ? `${fa(left)} بار دیگه!` : left === 3 ? "سه بار روی جعبه بزن" : "🎉"} className="gmc-o-gift">
			<button type="button" className="gmc-gift" data-taps={taps} data-art={art || undefined} key={taps < 3 ? taps : "open"} onClick={tap} aria-label={`جعبهٔ کادو؛ ${left > 0 ? `${fa(left)} ضربهٔ دیگر تا باز شدن` : "باز شد"}`}>
				<span className="gmc-gift-light" aria-hidden="true" />
				{art ? (
					<>
						<Art code="G2" size="100%" className="gmc-gift-lid" />
						<Art code="G1" size="88%" className="gmc-gift-box" />
					</>
				) : (
					<>
						<span className="gmc-gift-lid" aria-hidden="true">
							<span className="gmc-gift-bow" />
						</span>
						<span className="gmc-gift-box" aria-hidden="true" />
					</>
				)}
				{taps >= 3 ? <Burst n={20} kind="spark" spread={150} /> : null}
			</button>
			{taps >= 3 ? <Confetti /> : null}
		</OpeningFrame>
	);
}

const REEL = ["🍒", "⭐", "🍋", "💎", "🔔", "🍀"];

/** ماشین شانس: pull the lever; the reels spin and stop on three of a kind. */
export function SlotOpening({ card, auto, onOpen }: OpeningProps) {
	const win = card.purpose === "birthday" ? "🎂" : card.purpose === "congrats" ? "🏆" : "❤️";
	const strip = [...REEL, win];
	const [phase, setPhase] = useState(0); // 0 waiting · 1 spinning · 2 jackpot
	const [stopped, setStopped] = useState(0);
	const finish = useFinish(onOpen);
	const later = useLater();
	const play = useSfx(auto);
	const ticker = useRef<number | null>(null);
	useEffect(() => () => void (ticker.current !== null && window.clearInterval(ticker.current)), []);
	const pull = () => {
		if (phase) return;
		setPhase(1);
		play("lever");
		if (!auto) ticker.current = window.setInterval(() => play("tick"), 90);
		[1100, 1600, 2100].forEach((ms, i) =>
			later(ms, () => {
				setStopped(i + 1);
				play("thud");
				if (i === 2) {
					if (ticker.current !== null) window.clearInterval(ticker.current);
					setPhase(2);
					play("jackpot", 150);
				}
			}),
		);
		finish(4300);
	};
	useAuto(auto, pull);
	return (
		<OpeningFrame card={card} hint={phase === 2 ? "جایزهٔ بزرگ! 🎉" : phase ? "…" : "دسته رو بکش"} className="gmc-o-slot">
			<div className="gmc-stage gmc-slot" data-phase={phase} data-art={hasArt("L1") || undefined}>
				<span className="gmc-slot-body" aria-hidden="true">
					{hasArt("L1") ? <Art code="L1" size="100%" className="gmc-slot-art" /> : null}
					<span className="gmc-slot-sign">
						<span className="gmc-slot-bulbs">
							{Array.from({ length: 9 }, (_, i) => (
								<i key={i} style={{ "--i": i } as CSSProperties} />
							))}
						</span>
						{phase === 2 ? `جایزه برای ${card.to}!` : "شانست رو امتحان کن"}
					</span>
					<span className="gmc-slot-window">
						{[0, 1, 2].map((r) => (
							<span key={r} className="gmc-reel-box" data-stop={stopped > r || undefined}>
								<span className="gmc-reel-strip" style={{ "--r": r, "--k": strip.length - 1 } as CSSProperties} data-spin={(phase && stopped <= r) || undefined}>
									{[...strip, ...strip].map((x, i) => (
										<i key={i}>{x}</i>
									))}
								</span>
							</span>
						))}
					</span>
					<span className="gmc-slot-tray" />
				</span>
				<button type="button" className="gmc-lever" data-pulled={phase > 0 || undefined} onClick={pull} aria-label="کشیدن دستهٔ ماشین شانس" disabled={phase > 0}>
					{hasArt("L2") ? (
						<Art code="L2" size="100%" className="gmc-lever-art" />
					) : (
						<>
							<span className="gmc-lever-stick" aria-hidden="true" />
							<span className="gmc-lever-ball" aria-hidden="true" />
						</>
					)}
				</button>
				{phase === 2 ? <Burst n={18} kind="coin" spread={170} /> : null}
			</div>
			{phase === 2 ? <Confetti n={40} /> : null}
			<p className="gmc-sr" aria-live="polite">
				{phase === 2 ? `سه تا ${win}، جایزهٔ بزرگ` : ""}
			</p>
		</OpeningFrame>
	);
}

/** کیک تولد: blow the candles out (into the microphone, or tap them); then the birthday song. */
export function CakeOpening({ card, auto, onOpen }: OpeningProps) {
	const [out, setOut] = useState([false, false, false]);
	const [mic, setMic] = useState<"off" | "listening" | "denied">("off");
	const finish = useFinish(onOpen);
	const play = useSfx(auto);
	const stopMic = useRef<() => void>(() => undefined);
	useEffect(() => () => stopMic.current(), []);
	const blow = (i: number | "all") =>
		setOut((o) => {
			const n = o.map((v, j) => v || i === "all" || j === i);
			if (n.every((v, j) => v === o[j])) return o;
			play("blow");
			if (n.every(Boolean)) {
				stopMic.current();
				play("birthday", 500);
				finish(4200);
			}
			return n;
		});
	useEffect(() => {
		if (!auto) return;
		const t = [window.setTimeout(() => blow(0), 1100), window.setTimeout(() => blow(1), 1600), window.setTimeout(() => blow(2), 2100)];
		return () => t.forEach((x) => window.clearTimeout(x));
	}, [auto]); // eslint-disable-line react-hooks/exhaustive-deps
	const listen = async () => {
		try {
			const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
			const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
			const ac = new Ctor();
			const an = ac.createAnalyser();
			an.fftSize = 512;
			ac.createMediaStreamSource(stream).connect(an);
			const buf = new Float32Array(an.fftSize);
			let loud = 0;
			let raf = 0;
			stopMic.current = () => {
				cancelAnimationFrame(raf);
				stream.getTracks().forEach((t) => t.stop());
				ac.close().catch(() => undefined);
				stopMic.current = () => undefined;
			};
			setMic("listening");
			const tick = () => {
				an.getFloatTimeDomainData(buf);
				let sum = 0;
				for (const v of buf) sum += v * v;
				loud = Math.sqrt(sum / buf.length) > 0.12 ? loud + 1 : 0;
				if (loud > 5) {
					blow("all");
					return;
				}
				raf = requestAnimationFrame(tick);
			};
			tick();
		} catch {
			setMic("denied");
		}
	};
	const left = out.filter((v) => !v).length;
	const canMic = !auto && typeof navigator !== "undefined" && !!navigator.mediaDevices?.getUserMedia;
	const art = hasArt("C2");
	return (
		<OpeningFrame card={card} hint={left ? (mic === "listening" ? "حالا فوت کن! 🌬️" : "شمع‌ها رو فوت کن (لمسشون کن)") : "تولدت مبارک! 🎉"} className="gmc-o-cake">
			<div className="gmc-cake" data-art={art || undefined}>
				<Candles n={3} out={out} onBlow={(i) => blow(i)} />
				{art ? (
					<Art code="C2" size="100%" className="gmc-cake-art" />
				) : (
					<>
						<div className="gmc-cake-top" aria-hidden="true" />
						<div className="gmc-cake-body" aria-hidden="true" />
						<div className="gmc-cake-plate" aria-hidden="true" />
					</>
				)}
			</div>
			{canMic && left && mic !== "listening" ? (
				<button type="button" className="bd-secondary gmc-mic" onClick={listen}>
					🎤 {mic === "denied" ? "میکروفون اجازه نداره؛ لمسشون کن" : "با فوت توی میکروفون"}
				</button>
			) : null}
			<p className="gmc-sr" aria-live="polite">
				{left ? `${fa(left)} شمع روشن مانده` : "همهٔ شمع‌ها خاموش شد"}
			</p>
			{!left ? <Confetti /> : null}
		</OpeningFrame>
	);
}
