import type { MouseEvent } from "react";

/**
 * «Stretch Pill» (the owner's reference reel Dfor45ND65b, effect 4, 2026-11-29): on a − / + tap the
 * whole stepper pill stretches toward the side that was tapped and springs back, and the number in it
 * wobbles. The side is read from the button's position, so it suits left-to-right and right-to-left
 * pills alike. Call it from the button's onClick (after changing the value). Reduced motion: nothing.
 */
export function stretchPill(e: MouseEvent<HTMLElement>) {
	const button = e.currentTarget;
	const pill = button.parentElement;
	if (!pill || (typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches)) return;
	const b = button.getBoundingClientRect();
	const p = pill.getBoundingClientRect();
	const towardRight = b.left + b.width / 2 > p.left + p.width / 2;
	pill.style.transformOrigin = towardRight ? "left center" : "right center";
	const value = pill.querySelector<HTMLElement>("input, output, .bd-stepper-value");
	// restart the effect on every tap (a quick second tap starts it again)
	for (const el of [pill, value]) el?.classList.remove("bd-pill-stretch", "bd-pill-wobble");
	void pill.offsetWidth;
	pill.classList.add("bd-pill-stretch");
	value?.classList.add("bd-pill-wobble");
	button.classList.remove("bd-pill-press");
	void button.offsetWidth;
	button.classList.add("bd-pill-press");
}
