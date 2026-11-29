/**
 * Short vibrations for an outcome (the sign-in code: right / wrong), where the phone can:
 * - Android: the Vibration API (Chrome; inside the Bordino Android app only once the app declares the
 *   VIBRATE permission — Bordino_Mobile AndroidManifest, app 1.6).
 * - iPhone: Safari has no Vibration API, but switching a hidden `<input type=checkbox switch>` plays
 *   the system's own tap (iOS 18+); a pattern is a few of those taps in a row. Older iOS: nothing.
 * Anything else: nothing (never an error).
 */
export type Haptic = "success" | "error";

const PATTERNS: Record<Haptic, number[]> = {
	success: [35, 70, 55], // a short double pulse
	error: [80, 60, 80, 60, 120], // three firm buzzes
};
const IOS_TAPS: Record<Haptic, number> = { success: 2, error: 3 };

const isIos = () =>
	typeof navigator !== "undefined" && (/iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1));

function iosTap() {
	try {
		const label = document.createElement("label");
		label.setAttribute("aria-hidden", "true");
		label.style.display = "none";
		const input = document.createElement("input");
		input.type = "checkbox";
		input.setAttribute("switch", "");
		label.appendChild(input);
		document.head.appendChild(label);
		label.click();
		label.remove();
	} catch {
		/* no haptics here */
	}
}

export function haptic(kind: Haptic) {
	if (typeof window === "undefined") return;
	try {
		if (typeof navigator.vibrate === "function" && !isIos()) {
			navigator.vibrate(PATTERNS[kind]);
			return;
		}
	} catch {
		/* no vibration here */
	}
	if (isIos()) for (let i = 0; i < IOS_TAPS[kind]; i += 1) window.setTimeout(iosTap, i * 130);
}
