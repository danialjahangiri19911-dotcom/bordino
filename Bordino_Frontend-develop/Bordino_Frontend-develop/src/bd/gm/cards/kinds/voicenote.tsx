"use client";

import { useEffect, useRef, useState } from "react";

import Icon from "../../../Icon";
import { fa } from "../../../format";
import { lenOf } from "../api";
import { useLater, useSfx } from "../openings/kit";
import { type KindProps, KindEnd, Letter, VoicePlay } from "./common";

/**
 * «یادداشت صوتی»: the photos taped to a board like polaroids, and an envelope whose label they peel off to
 * hear the voice. Tap a polaroid to see it big. The demo peels the label by itself and starts over.
 */
export function VoiceNote({ card, mode, end, again }: KindProps) {
	const demo = mode === "demo";
	const [open, setOpen] = useState(false);
	const [zoom, setZoom] = useState<number | null>(null);
	const play = useSfx(demo);
	const later = useLater();
	const close = useRef<HTMLButtonElement>(null);
	useEffect(() => {
		if (!demo) return;
		later(1700, () => setOpen(true));
		later(5600, again);
	}, [demo, later, again]);
	useEffect(() => {
		if (zoom !== null) close.current?.focus();
	}, [zoom]);
	const peel = () => {
		if (open) return;
		setOpen(true);
		play("rip");
		play("chime", 450);
	};
	const photos = card.photos.slice(0, 6);
	const shown = zoom !== null ? photos[zoom] : null;
	return (
		<div className="gmx-vn" data-open={open || undefined} data-photos={photos.length || undefined}>
			<p className="gmx-vn-title" data-len={lenOf(card.title, 34, 70)}>{card.title}</p>
			{photos.length ? (
				<div className="gmx-board">
					{photos.map((p, i) => (
						<button
							key={p.name}
							type="button"
							className="gmx-pin"
							style={{ "--r": `${((i * 37) % 13) - 6}deg`, "--i": i } as React.CSSProperties}
							onClick={() => setZoom(i)}
							tabIndex={demo ? -1 : 0}
							aria-label={`عکس ${fa(i + 1)}${p.caption ? `: ${p.caption}` : ""}؛ بزرگش کن`}
						>
							<span className="gmx-tape" aria-hidden="true" />
							<img src={p.url} alt="" loading={i < 3 ? "eager" : "lazy"} />
							{p.caption ? <span className="gmx-pin-cap">{p.caption}</span> : null}
						</button>
					))}
				</div>
			) : null}
			<div className="gmx-vn-env">
				<span className="gmx-vn-flap" aria-hidden="true" />
				<div className="gmx-vn-inside">{open ? <VoicePlay card={card} autoplay={!demo} label={card.from ? `صدای ${card.from}` : "صدای من"} /> : null}</div>
				<button type="button" className="gmx-vn-label" onClick={peel} aria-disabled={open || undefined} aria-label="برچسب رو بکن و صدا رو بشنو" tabIndex={demo ? -1 : 0}>
					<span className="gmx-vn-seal" aria-hidden="true">
						♥
					</span>
					<span className="gmx-vn-kind">★ یادداشت صوتی</span>
					<span className="gmx-vn-who">
						{card.from ? (
							<>
								از <b>{card.from}</b> ·{" "}
							</>
						) : null}
						برای <b>{card.to}</b>
					</span>
					<span className="gmx-vn-how">برچسب رو بکن، صدا رو بشنو</span>
				</button>
			</div>
			{open && !demo ? (
				<KindEnd card={card} end={end} again={again}>
					<Letter card={card} />
				</KindEnd>
			) : null}
			{shown ? (
				<div className="gmx-zoom" role="dialog" aria-modal="true" aria-label={shown.caption || `عکس ${fa((zoom ?? 0) + 1)}`} onKeyDown={(e) => e.key === "Escape" && setZoom(null)}>
					<figure className="gmc-polaroid" data-top>
						<img src={shown.url} alt={shown.caption || ""} />
						<figcaption>{shown.caption}</figcaption>
					</figure>
					<button ref={close} type="button" className="bd-secondary" onClick={() => setZoom(null)}>
						<Icon name="x" /> بستن
					</button>
				</div>
			) : null}
		</div>
	);
}
