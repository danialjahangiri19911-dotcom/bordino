"use client";

import { useEffect, useRef, useState } from "react";

import Icon from "../../../Icon";
import { fa } from "../../../format";
import { lenOf } from "../api";
import { useLater, useSfx } from "../openings/kit";
import { type KindProps, KindEnd, Letter, VoicePlay } from "./common";

const TAPE = ["#f7c6d4", "#bfe3d0", "#fde2a6", "#c9d8f6", "#e3cff5"];
const STICKERS = ["✿", "★", "♡", "☀", "❀", "✦"];

type Leaf = { kind: "cover" } | { kind: "photo"; i: number } | { kind: "letter" } | { kind: "voice" } | { kind: "back" };

/**
 * «دفترچهٔ خاطرات»: a spiral-bound book. The cover, then a page per photo (a taped polaroid with the maker's
 * line under it, a sticker, the page number), the letter, the voice in an envelope (when there is one), and
 * the back cover. Pages turn like a Persian book (to the right) with the buttons, a swipe or the arrow keys.
 */
export function Scrapbook({ card, mode, end, again }: KindProps) {
	const demo = mode === "demo";
	const leaves: Leaf[] = [{ kind: "cover" }, ...card.photos.map((_, i) => ({ kind: "photo" as const, i })), ...(card.letter ? [{ kind: "letter" as const }] : []), ...(card.voice ? [{ kind: "voice" as const }] : []), { kind: "back" }];
	const [at, setAt] = useState(0);
	const play = useSfx(demo);
	const later = useLater();
	const swipe = useRef<number | null>(null);
	const turn = (d: number) => {
		const k = Math.max(0, Math.min(leaves.length - 1, at + d));
		if (k === at) return;
		setAt(k);
		play("rustle");
	};
	useEffect(() => {
		if (!demo) return;
		later(1300, () => setAt(1));
		later(2900, () => setAt(2));
		later(4500, () => setAt(3));
		later(6300, again);
	}, [demo, later, again]);
	const last = at === leaves.length - 1;
	return (
		<div
			className="gmx-book-wrap"
			onKeyDown={(e) => {
				if (e.key === "ArrowLeft") turn(1);
				if (e.key === "ArrowRight") turn(-1);
			}}
		>
			<div
				className="gmx-book"
				data-open={at > 0 || undefined}
				onPointerDown={(e) => (swipe.current = e.clientX)}
				onPointerCancel={() => (swipe.current = null)}
				onPointerUp={(e) => {
					if (swipe.current === null) return;
					const dx = e.clientX - swipe.current;
					swipe.current = null;
					if (Math.abs(dx) > 40) turn(dx > 0 ? 1 : -1); // (a Persian book: drag to the right to turn on)
				}}
			>
				{leaves.map((leaf, k) => (
					<section
						key={k}
						className={`gmx-leaf gmx-leaf-${leaf.kind}`}
						data-turned={k < at || undefined}
						style={{ zIndex: k < at ? k : leaves.length - k } as React.CSSProperties}
						aria-hidden={k !== at || undefined}
						aria-label={leaf.kind === "photo" ? `صفحهٔ ${fa(leaf.i + 1)}` : undefined}
					>
						<span className="gmx-rings" aria-hidden="true" />
						{leaf.kind === "cover" ? (
							<button type="button" className="gmx-cover" onClick={() => turn(1)} tabIndex={k === at && !demo ? 0 : -1} aria-label="دفترچه رو باز کن">
								<span className="gmx-washi" style={{ "--t": TAPE[0] } as React.CSSProperties} aria-hidden="true" />
								<span className="gmx-cover-label">
									<b data-len={lenOf(card.title, 34, 70)}>{card.title}</b>
									<span>برای {card.to}</span>
									{card.from ? <small>از {card.from}</small> : null}
								</span>
								<span className="gmx-cover-how">باز کن ✨</span>
							</button>
						) : null}
						{leaf.kind === "photo" ? (
							<div className="gmx-page">
								<figure className="gmx-snap" style={{ "--r": `${((leaf.i * 29) % 9) - 4}deg` } as React.CSSProperties}>
									<span className="gmx-washi" style={{ "--t": TAPE[(leaf.i + 1) % TAPE.length] } as React.CSSProperties} aria-hidden="true" />
									<img src={card.photos[leaf.i].url} alt={card.photos[leaf.i].caption || `عکس ${fa(leaf.i + 1)}`} loading={Math.abs(k - at) <= 1 ? "eager" : "lazy"} draggable={false} />
								</figure>
								{card.photos[leaf.i].caption ? <p className="gmx-hand" data-len={lenOf(card.photos[leaf.i].caption, 40, 80)}>{card.photos[leaf.i].caption}</p> : null}
								<span className="gmx-sticker" aria-hidden="true">
									{STICKERS[leaf.i % STICKERS.length]}
								</span>
								<span className="gmx-page-n" aria-hidden="true">
									{fa(leaf.i + 1)}
								</span>
							</div>
						) : null}
						{leaf.kind === "letter" ? (
							<div className="gmx-page">
								<Letter card={card} className="gmx-hand-letter" />
							</div>
						) : null}
						{leaf.kind === "voice" ? (
							<div className="gmx-page gmx-page-voice">
								<span className="gmx-envelope" aria-hidden="true">
									✉
								</span>
								<p className="gmx-hand">یه صدا هم برات گذاشتم</p>
								{k === at ? <VoicePlay card={card} label={card.voice_label} /> : null}
							</div>
						) : null}
						{leaf.kind === "back" ? (
							<div className="gmx-page gmx-page-back">
								<p className="gmx-fin">پایان ✨</p>
								{k === at && !demo ? <KindEnd card={card} end={end} again={again} /> : null}
							</div>
						) : null}
					</section>
				))}
			</div>
			{at > 0 && !demo ? (
				<div className="gmc-nav gmx-book-nav">
					<button type="button" className="bd-text-btn" onClick={() => turn(-1)} aria-label="صفحهٔ قبلی">
						<Icon name="arrow-right" />
					</button>
					<span className="gmx-reel-count">
						{fa(at)} از {fa(leaves.length - 1)}
					</span>
					{!last ? (
						<button type="button" className="bd-action gmc-next" onClick={() => turn(1)} aria-label="صفحهٔ بعدی">
							ورق بزن <Icon name="arrow-left" />
						</button>
					) : null}
				</div>
			) : null}
		</div>
	);
}
