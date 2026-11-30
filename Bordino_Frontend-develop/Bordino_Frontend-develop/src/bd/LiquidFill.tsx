import type { CSSProperties } from "react";

// The surface: 8 waves over the 200-unit strip (it is twice the box wide and slides by half, so the
// visible part always shows about four crests).
const wave = (amp: number) => {
	let d = `M0 10 Q 6.25 ${10 - amp} 12.5 10`;
	for (let x = 25; x <= 200; x += 12.5) d += ` T ${x} 10`;
	return `${d} V 20 H 0 Z`;
};
const FRONT = wave(8);
const BACK = wave(6);

/**
 * «Liquid Fill» (the owner's loader reel Df89deNqJAU, loader 10, 2026-11-30): a liquid with a moving
 * wavy surface, its level 0…1, drawn BEHIND a box's own content (nothing in the box changes). The box
 * needs the class `bd-liquid-host` (position + isolation). Colour: the box's --liquid (the game's
 * accent by default). Reduced motion: the level only, no waves.
 * (Dowr's screen is drawn by its own script: it gets the same markup from liquidMarkup().)
 */
export default function LiquidFill({ level }: { level: number }) {
	const l = Math.max(0, Math.min(1, Number.isFinite(level) ? level : 0));
	return (
		<span className="bd-liquid" aria-hidden="true" data-empty={l < 0.005 ? "" : undefined} style={{ "--level": l } as CSSProperties}>
			<span className="bd-liquid-body">
				<svg className="bd-liquid-wave bd-liquid-wave-back" viewBox="0 0 200 20" preserveAspectRatio="none">
					<path d={BACK} />
				</svg>
				<svg className="bd-liquid-wave" viewBox="0 0 200 20" preserveAspectRatio="none">
					<path d={FRONT} />
				</svg>
			</span>
		</span>
	);
}

/** The same liquid as HTML, for a screen drawn outside React (Dowr). */
export const liquidMarkup = () =>
	'<span class="bd-liquid" aria-hidden="true" data-empty="" style="--level:0"><span class="bd-liquid-body">' +
	'<svg class="bd-liquid-wave bd-liquid-wave-back" viewBox="0 0 200 20" preserveAspectRatio="none"><path d="' + BACK + '"/></svg>' +
	'<svg class="bd-liquid-wave" viewBox="0 0 200 20" preserveAspectRatio="none"><path d="' + FRONT + '"/></svg>' +
	"</span></span>";

/** Sets a liquid made by liquidMarkup() (0…1). */
export function setLiquid(el: HTMLElement, level: number) {
	const l = Math.max(0, Math.min(1, Number.isFinite(level) ? level : 0));
	el.style.setProperty("--level", String(l));
	el.toggleAttribute("data-empty", l < 0.005);
}
