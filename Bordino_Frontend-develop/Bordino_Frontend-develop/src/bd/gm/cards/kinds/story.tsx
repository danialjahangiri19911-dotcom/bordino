"use client";

import { useEffect, useState } from "react";

import Icon from "../../../Icon";
import { fa } from "../../../format";
import { lenOf } from "../api";
import { reduced, useLater, useSfx } from "../openings/kit";
import { type KindProps, KindEnd, VoicePlay } from "./common";

type Phase = "clap" | "count" | "reel" | "letter" | "end";
const FRAME_MS = 4200;

/**
 * «داستان ما»: an old film of their story. Tap the clapperboard → a 3-2-1 film leader → the photos roll by
 * on a film strip, each with its «when» and its words (it moves on by itself; it can be paused or stepped)
 * → the letter as a silent film's title card (with the voice, if there is one) → «پایان».
 */
export function Story({ card, mode, end, again }: KindProps) {
	const demo = mode === "demo";
	const [phase, setPhase] = useState<Phase>("clap");
	const [clapped, setClapped] = useState(false);
	const [count, setCount] = useState(3);
	const [i, setI] = useState(0);
	const [paused, setPaused] = useState(false);
	const play = useSfx(demo);
	const later = useLater();
	const photos = card.photos;
	const clap = () => {
		if (clapped) return;
		setClapped(true);
		play("thud");
		later(reduced() ? 50 : 750, () => setPhase(reduced() ? "reel" : "count"));
	};
	useEffect(() => {
		if (!demo) return;
		later(1000, clap);
		later(6200, again);
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [demo]);
	// the leader: 3, 2, 1 (faster in the demo)
	useEffect(() => {
		if (phase !== "count") return;
		play("tick");
		const t = window.setTimeout(
			() => {
				if (count > 1) setCount((c) => c - 1);
				else {
					setPhase("reel");
					play("whir");
				}
			},
			demo ? 420 : 950,
		);
		return () => window.clearTimeout(t);
	}, [phase, count, demo, play]);
	// the reel moves on by itself
	useEffect(() => {
		if (phase !== "reel" || paused || demo) return;
		const t = window.setTimeout(() => (i < photos.length - 1 ? setI(i + 1) : setPhase("letter")), FRAME_MS);
		return () => window.clearTimeout(t);
	}, [phase, i, paused, demo, photos.length]);
	const step = (d: number) => {
		const k = i + d;
		if (k < 0) return;
		if (k >= photos.length) setPhase("letter");
		else {
			setI(k);
			play("rustle");
		}
	};
	return (
		<div className="gmx-story" data-phase={phase}>
			<span className="gmx-grain" aria-hidden="true" />
			{phase === "clap" ? (
				<div className="gmx-clap-wrap">
					<button type="button" className="gmx-clap" data-clapped={clapped || undefined} onClick={clap} aria-label="کلاکت رو بزن" tabIndex={demo ? -1 : 0}>
						<span className="gmx-clap-arm" aria-hidden="true" />
						<span className="gmx-clap-body">
							<b>داستان ما</b>
							<span>
								<small>برای</small> {card.to}
							</span>
							{card.from ? (
								<span>
									<small>کارگردان</small> {card.from}
								</span>
							) : null}
							<span>
								<small>صحنه</small> ۱ <small>برداشت</small> ۱
							</span>
						</span>
					</button>
					<p className="gmc-hint">کلاکت رو بزن 🎬</p>
				</div>
			) : null}
			{phase === "count" ? (
				<div className="gmx-leader" aria-label={`${fa(count)}`} key={count}>
					<span className="gmx-leader-sweep" aria-hidden="true" />
					<span className="gmx-leader-n">{fa(count)}</span>
				</div>
			) : null}
			{phase === "reel" && photos.length ? (
				<div className="gmx-reel">
					<p className="gmx-reel-title" data-len={lenOf(card.title, 34, 70)}>{card.title}</p>
					<div className="gmx-film" aria-live="polite">
						<div className="gmx-film-track" style={{ "--i": i } as React.CSSProperties}>
							{photos.map((p, k) => (
								<figure key={p.name} className="gmx-frame" data-on={k === i || undefined} aria-hidden={k !== i || undefined}>
									{p.date ? <span className="gmx-frame-date">{p.date}</span> : null}
									<img src={p.url} alt={k === i ? p.caption || `صحنهٔ ${fa(k + 1)}` : ""} loading={k <= i + 1 ? "eager" : "lazy"} />
								</figure>
							))}
						</div>
					</div>
					<p className="gmx-subtitle" key={i} data-len={lenOf(photos[i]?.caption, 60, 110)}>
						{photos[i]?.caption}
					</p>
					<div className="gmx-reel-nav">
						<button type="button" className="bd-text-btn" onClick={() => step(-1)} aria-label="صحنهٔ قبلی" style={i === 0 ? { visibility: "hidden" } : undefined}>
							<Icon name="arrow-right" />
						</button>
						<span className="gmx-reel-count">
							صحنهٔ {fa(i + 1)} از {fa(photos.length)}
						</span>
						<button type="button" className="bd-text-btn" onClick={() => setPaused((x) => !x)} aria-label={paused ? "ادامه" : "مکث"}>
							<Icon name={paused ? "play" : "pause"} />
						</button>
						<button type="button" className="bd-text-btn" onClick={() => step(1)} aria-label="صحنهٔ بعدی">
							<Icon name="arrow-left" />
						</button>
					</div>
				</div>
			) : null}
			{phase === "reel" && !photos.length ? <EmptyReel onDone={() => setPhase("letter")} /> : null}
			{phase === "letter" ? (
				<div className="gmx-intertitle">
					<span className="gmx-ornament" aria-hidden="true">
						❦
					</span>
					<h2 data-len={lenOf(card.title, 34, 70)}>{card.title}</h2>
					{card.letter ? <p>{card.letter}</p> : null}
					{card.voice ? <VoicePlay card={card} autoplay={!demo} label={card.voice_label} /> : null}
					<button type="button" className="bd-action" onClick={() => setPhase("end")}>
						ادامه <Icon name="arrow-left" />
					</button>
				</div>
			) : null}
			{phase === "end" ? (
				<div className="gmx-the-end">
					<p className="gmx-fin">پایان</p>
					<KindEnd card={card} end={end} again={again} />
				</div>
			) : null}
		</div>
	);
}

function EmptyReel({ onDone }: { onDone: () => void }) {
	useEffect(() => {
		const t = window.setTimeout(onDone, 600);
		return () => window.clearTimeout(t);
	}, [onDone]);
	return null;
}
