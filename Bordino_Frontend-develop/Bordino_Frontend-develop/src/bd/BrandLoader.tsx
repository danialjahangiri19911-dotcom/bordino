import type { CSSProperties } from "react";

/**
 * Loading: the Bordino «ب» tile flipping (the owner's reference reel, «Flipping Square», 2026-11-29):
 * over top-to-bottom, a pause, over side-to-side, a pause — with a shiny moving light round its edge
 * (as the sign-in code tiles). Two faces; the letter is turned while its face is hidden, so it is
 * always upright when seen. Colours: the palette's accent / onPrimary inside a page, the brand red and
 * white where no palette applies yet (the start-up screen). Reduced motion: a still tile and edge.
 */
export default function BrandLoader({ size = 56, label = "در حال بارگذاری" }: { size?: number; label?: string }) {
	return (
		<span className="bd-flip" role="status" aria-label={label} style={{ "--s": `${size}px` } as CSSProperties}>
			<span className="bd-flip-tile" aria-hidden="true">
				<span className="bd-flip-face bd-flip-front">
					<b>ب</b>
				</span>
				<span className="bd-flip-face bd-flip-back">
					<b>ب</b>
				</span>
			</span>
		</span>
	);
}
