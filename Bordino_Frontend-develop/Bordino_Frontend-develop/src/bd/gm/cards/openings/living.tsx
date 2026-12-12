"use client";

import { useRef, useState } from "react";

import { fa } from "../../../format";
import { Art, Burst, Confetti, Hearts, type OpeningProps, OpeningFrame, hasArt, useAuto, useFinish, useLater, useSfx } from "./kit";

/** قلقلک هاپو: tickle the puppy (tap or rub) until it rolls over laughing. */
export function DogOpening({ card, auto, onOpen }: OpeningProps) {
	const NEED = 5;
	const [tickles, setTickles] = useState(0);
	const [giggling, setGiggling] = useState(false);
	const finish = useFinish(onOpen);
	const later = useLater();
	const play = useSfx(auto);
	const rubbed = useRef(0);
	const last = useRef<{ x: number; y: number } | null>(null);
	const tickle = () =>
		setTickles((n) => {
			if (n >= NEED) return n;
			if (n + 1 === NEED) {
				play("giggle");
				play("woof", 700);
				play("chime", 1000);
				finish(3000);
			} else {
				play("giggle");
				setGiggling(true);
				later(650, () => setGiggling(false));
			}
			return n + 1;
		});
	useAuto(auto, tickle, NEED, 520, 900);
	const done = tickles >= NEED;
	return (
		<OpeningFrame card={card} hint={done ? "😂" : tickles ? `بازم! ${fa(NEED - tickles)} بار دیگه` : "قلقلکش بده"} className="gmc-o-dog">
			<button
				type="button"
				className="gmc-stage gmc-dog"
				data-giggle={giggling || undefined}
				data-done={done || undefined}
				onClick={tickle}
				onPointerDown={(e) => {
					last.current = { x: e.clientX, y: e.clientY };
				}}
				onPointerMove={(e) => {
					if (!last.current || done) return;
					rubbed.current += Math.hypot(e.clientX - last.current.x, e.clientY - last.current.y);
					last.current = { x: e.clientX, y: e.clientY };
					if (rubbed.current > 160) {
						rubbed.current = 0;
						tickle();
					}
				}}
				onPointerUp={() => {
					last.current = null;
				}}
				aria-label={done ? "از خنده غلت زد" : `قلقلک دادن توله‌سگ؛ ${fa(NEED - tickles)} بار دیگر`}
			>
				<span className="gmc-dog-pic" key={done ? "d3" : giggling ? "d2" : "d1"} aria-hidden="true">
					<Art code={done ? "D3" : giggling ? "D2" : "D1"} size="calc(var(--s) * .62)" />
				</span>
				{giggling || done ? (
					<span className="gmc-haha" aria-hidden="true">
						<i>هه</i>
						<i>هه</i>
						<i>هه</i>
					</span>
				) : null}
				{done ? <Hearts n={8} /> : null}
			</button>
		</OpeningFrame>
	);
}

/** قلب تپنده: each tap makes it beat faster, until it bursts into hearts and petals. */
export function HeartOpening({ card, auto, onOpen }: OpeningProps) {
	const [beats, setBeats] = useState(0);
	const finish = useFinish(onOpen);
	const play = useSfx(auto);
	const tap = () =>
		setBeats((n) => {
			if (n >= 4) return n;
			if (n + 1 === 4) {
				play("pop");
				play("sparkle", 120);
				play("chime", 400);
				finish(2000);
			} else play("beat");
			return n + 1;
		});
	useAuto(auto, tap, 4, 500);
	return (
		<OpeningFrame card={card} hint={beats ? "بازم!" : "قلب رو لمس کن"} className="gmc-o-heart">
			<div className="gmc-heart-wrap">
				<button type="button" className="gmc-heart" data-beats={beats} data-art={hasArt("H1") || undefined} onClick={tap} aria-label={`قلب؛ ${beats >= 4 ? "باز شد" : `${fa(4 - beats)} لمس دیگر`}`}>
					{hasArt("H1") ? (
						<Art code="H1" size="100%" />
					) : (
						<svg viewBox="0 0 24 24" aria-hidden="true">
							<defs>
								<radialGradient id="gmc-heart-g" cx="35%" cy="30%" r="75%">
									<stop offset="0" stopColor="#ff9db5" />
									<stop offset=".45" stopColor="#ff4d7a" />
									<stop offset="1" stopColor="#c8174a" />
								</radialGradient>
							</defs>
							<path fill="url(#gmc-heart-g)" d="M12 21s-7.5-4.6-9.6-9.3C.9 8.3 3 4.5 6.7 4.5c2.1 0 3.6 1.2 5.3 3.1 1.7-1.9 3.2-3.1 5.3-3.1 3.7 0 5.8 3.8 4.3 7.2C19.5 16.4 12 21 12 21z" />
							<ellipse cx="7.6" cy="8.4" rx="2" ry="1.2" fill="#fff" opacity=".55" transform="rotate(-35 7.6 8.4)" />
						</svg>
					)}
				</button>
				{beats >= 4 ? (
					<>
						<Burst n={26} kind="heart" spread={170} />
						<Burst n={16} kind="petal" spread={120} />
					</>
				) : null}
			</div>
			{beats >= 4 ? <Confetti n={30} /> : null}
		</OpeningFrame>
	);
}

/** شکوفه: the bud opens, blooms, and its petals fly everywhere. */
export function BloomOpening({ card, auto, onOpen }: OpeningProps) {
	const [stage, setStage] = useState(0); // 0 bud · 1 half open · 2 in bloom
	const finish = useFinish(onOpen);
	const later = useLater();
	const play = useSfx(auto);
	const go = () => {
		if (stage) return;
		setStage(1);
		play("rustle");
		later(700, () => {
			setStage(2);
			play("bloom");
			play("sparkle", 300);
		});
		finish(3200);
	};
	useAuto(auto, go);
	return (
		<OpeningFrame card={card} hint={stage === 2 ? "🌸" : "بزن تا شکوفه بده"} className="gmc-o-bloom">
			<button type="button" className="gmc-stage gmc-bloom" data-stage={stage} onClick={go} aria-label="باز کردن غنچه" disabled={stage > 0}>
				<span className="gmc-pill" aria-hidden="true">باز کن</span>
				<span className="gmc-bloom-flower" key={stage} aria-hidden="true">
					<Art code={["F1", "F2", "F3"][stage]} size="calc(var(--s) * .56)" />
				</span>
				<span className="gmc-ground" aria-hidden="true" />
				{stage === 2 ? <Burst n={24} kind="petal" spread={180} /> : null}
			</button>
			{stage === 2 ? <Confetti n={40} /> : null}
		</OpeningFrame>
	);
}
