"use client";

import { useEffect, useRef, useState } from "react";

import { landingShot } from "./games";

/**
 * A game's phone screenshot with a placeholder (2026-12-11, image-loading review): until the picture
 * has arrived, its frame shows the look's own background with a soft moving sheen (never a black or
 * empty box), then the picture covers it. The frame keeps the picture's 9:16 shape, so nothing moves
 * when it arrives.
 *
 * The placeholder is the frame's own background: a picture not yet loaded is transparent, so it shows
 * even in the server's HTML, before any script (the picture is never hidden waiting for the script).
 * `data-ok` (set once the picture is in, also for one that loaded before the script ran) stops the sheen.
 */
export default function Shot({
	look,
	shot,
	alt = "",
	eager = false,
	priority = false,
	className = "",
}: {
	look: string;
	shot: string;
	alt?: string;
	/** Load now, not when it scrolls near. */
	eager?: boolean;
	/** The page's main picture: also ahead of the other pictures. */
	priority?: boolean;
	className?: string;
}) {
	const img = useRef<HTMLImageElement>(null);
	const src = landingShot(look, shot);
	const [ok, setOk] = useState<string | null>(null);
	// A picture that arrived before the page's script ran (or from the cache) fires no load event here.
	useEffect(() => {
		const el = img.current;
		if (el?.complete && el.naturalWidth > 0) setOk(src);
	}, [src]);
	return (
		<span className={`ld-shot ${className}`} data-look={look} data-ok={ok === src ? "" : undefined}>
			<img
				ref={img}
				src={src}
				alt={alt}
				width={405}
				height={720}
				loading={eager || priority ? "eager" : "lazy"}
				fetchPriority={priority ? "high" : undefined}
				decoding="async"
				onLoad={() => setOk(src)}
			/>
		</span>
	);
}
