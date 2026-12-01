"use client";

/*
 * The animated sign-in code (from the caffemenu sign-in, components/glass-otp.tsx, 2026-11-28), in
 * this app's colours and shapes (app.css «rt-otp-*»). Used by the player sign-in (/pwa/otp, 4 digits)
 * and «بردینو ادمین» (/ops/login, 6 digits).
 *   typing     the tiles; the next empty one glows (accent) and blinks a caret
 *   verifying  the tiles leave the row and orbit the centre while the server checks, a colourful bar
 *              running round each tile's edge (reduced motion: no orbit, a still colourful ring)
 *   success    they collapse into one tile, a green ring pulses out, a check is drawn
 *   error      the row snaps back and shakes red, then clears for another try
 * Right and wrong also vibrate where the phone can (bd/haptics.ts).
 * Nothing here talks to the server: a page drives the phase with useCodePhase(), which holds each
 * state long enough to be seen (a 60 ms answer would otherwise flash past as a glitch).
 */
import { type CSSProperties, type RefObject, useCallback, useEffect, useRef, useState } from "react";

import Icon from "./Icon";
import { fa } from "./format";
import { haptic } from "./haptics";

export type CodePhase = "idle" | "verifying" | "success" | "error";

// Slowed down 2026-11-29 (the owner: too fast; on an iPhone it went unnoticed).
const MIN_VERIFY_MS = 2200; // into the circle, then about one slow turn with the colour bars running
const SUCCESS_MS = 2000; // collapse + ring + check, before the page moves on
const ERROR_MIN_MS = 1100; // a wrong answer still shows the checking first
const ERROR_MS = 1100; // the shake, then back to typing
const reducedMotion = () => typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/** Persian (۰–۹) and Arabic-Indic (٠–٩) digits → ASCII; everything else is dropped. */
export function codeDigits(text: string): string {
	return text
		.replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
		.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
		.replace(/\D/g, "");
}

/**
 * The phase machine. `begin()` when the code is sent; `succeed(then)` shows the tick (after at least
 * one orbit) and runs `then` once it has been seen; `fail(show, cleared)` shakes red (`show` puts the
 * message up), then goes back to typing and runs `cleared`. `holdLeft()`: how much longer the tick
 * wants the screen.
 */
export function useCodePhase() {
	const [phase, setPhase] = useState<CodePhase>("idle");
	const startedAt = useRef(0);
	const successAt = useRef(0);
	const timers = useRef<number[]>([]);
	useEffect(() => () => timers.current.forEach((t) => window.clearTimeout(t)), []);
	const later = useCallback((ms: number, run: () => void) => {
		timers.current.push(window.setTimeout(run, Math.max(0, ms)));
	}, []);
	const begin = useCallback(() => {
		startedAt.current = Date.now();
		setPhase("verifying");
	}, []);
	const succeed = useCallback(
		(then?: () => void) => {
			const reduced = reducedMotion();
			// Reduced motion still holds «checking» (the still colour ring) long enough to be seen.
			later((reduced ? 1200 : MIN_VERIFY_MS) - (Date.now() - startedAt.current), () => {
				successAt.current = Date.now();
				setPhase("success");
				haptic("success");
				if (then) later(reduced ? 900 : SUCCESS_MS, then);
			});
		},
		[later],
	);
	const fail = useCallback(
		(show: () => void, cleared?: () => void) => {
			const reduced = reducedMotion();
			later((reduced ? 700 : ERROR_MIN_MS) - (Date.now() - startedAt.current), () => {
				show();
				setPhase("error");
				haptic("error");
				// The shake plays with the digits still shown; then they clear. Never 0 ms: React would
				// fold error → idle into one render and the tiles would never clear.
				later(reduced ? 600 : ERROR_MS, () => {
					setPhase("idle");
					cleared?.();
				});
			});
		},
		[later],
	);
	const holdLeft = useCallback(() => (phase === "success" ? (reducedMotion() ? 900 : SUCCESS_MS) - (Date.now() - successAt.current) : 0), [phase]);
	return { phase, begin, succeed, fail, holdLeft };
}

/**
 * The tiles. ONE real <input> lies over them (invisible), so SMS autofill (one-time-code), paste and
 * screen readers work exactly as on a plain field; the tiles are only a picture of its value.
 */
export function CodeTiles({
	length,
	value,
	phase,
	onType,
	inputRef,
	readOnly,
	label,
	autoFocus = true,
}: {
	length: number;
	value: string;
	phase: CodePhase;
	/** The field's new text (already ASCII digits, at most `length`). */
	onType: (code: string) => void;
	inputRef?: RefObject<HTMLInputElement>;
	readOnly?: boolean;
	label?: string;
	autoFocus?: boolean;
}) {
	const own = useRef<HTMLInputElement>(null);
	const field = inputRef ?? own;
	const [focused, setFocused] = useState(false);
	const keepCaretAtEnd = () => {
		const el = field.current;
		if (el && (el.selectionStart !== el.value.length || el.selectionEnd !== el.value.length)) el.setSelectionRange(el.value.length, el.value.length);
	};
	const active = focused && phase === "idle" && value.length < length ? value.length : -1;
	const radius = length > 4 ? 68 : 63; // full-size tiles in the circle (2026-12-01: they were too small at .8)
	return (
		<div className="rt-otp-stage" data-phase={phase} data-len={length} dir="ltr">
			<input
				ref={field}
				className="rt-otp-input"
				type="text"
				inputMode="numeric"
				pattern="[0-9]*"
				autoComplete="one-time-code"
				name="one-time-code"
				dir="ltr"
				aria-label={label ?? `کد ${fa(length)} رقمی`}
				aria-invalid={phase === "error" || undefined}
				value={value}
				readOnly={readOnly || phase === "verifying" || phase === "success"}
				autoFocus={autoFocus}
				onChange={(event) => onType(codeDigits(event.target.value).slice(0, length))}
				onFocus={() => {
					setFocused(true);
					keepCaretAtEnd();
				}}
				onBlur={() => setFocused(false)}
				onSelect={keepCaretAtEnd}
				onClick={keepCaretAtEnd}
			/>
			<div className="rt-otp-orbit" aria-hidden="true">
				{Array.from({ length }, (_, i) => {
					const deg = (360 / length) * i;
					const rad = (deg * Math.PI) / 180;
					const style = {
						"--i": i,
						"--col": i - (length - 1) / 2,
						"--rot": `${deg}deg`,
						"--ox": `${(Math.sin(rad) * radius).toFixed(2)}px`,
						"--oy": `${(-Math.cos(rad) * radius).toFixed(2)}px`,
					} as CSSProperties;
					const d = value[i];
					return (
						<span key={i} className="rt-otp-tile" style={style} data-filled={d ? "" : undefined} data-active={i === active ? "" : undefined}>
							{d ? (
								<span key={d} className="rt-otp-digit">
									{fa(Number(d))}
								</span>
							) : i === active ? (
								<span className="rt-otp-caret" />
							) : null}
						</span>
					);
				})}
			</div>
			<div className="rt-otp-core" aria-hidden="true">
				<span className="rt-otp-ring" />
				{Array.from({ length: 8 }, (_, k) => (
					<span key={k} className="rt-otp-dot" style={{ "--k": k } as CSSProperties} />
				))}
				<span className="rt-otp-core-tile">
					<svg className="rt-otp-check" viewBox="0 0 24 24">
						<path d="M5 12.5l4.2 4.2L19 7" />
					</svg>
				</span>
			</div>
			<span className="bd-visually-hidden" role="status" aria-live="polite">
				{phase === "verifying" ? "در حال بررسی کد…" : phase === "success" ? "کد تأیید شد" : ""}
			</span>
		</div>
	);
}

const clock = (seconds: number) => `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`.replace(/\d/g, (d) => "۰۱۲۳۴۵۶۷۸۹"[Number(d)]);

/** «ارسال مجدد ۰۰:۳۹» while the wait runs, then «ارسال مجدد» to tap: small, centred, in the accent,
 * between the tiles and the button (as in the reference video). */
export function ResendLine({ seconds, disabled, onResend }: { seconds: number; disabled?: boolean; onResend: () => void }) {
	return (
		<p className="rt-otp-resend" aria-live="polite">
			{seconds > 0 ? (
				<span className="rt-otp-resend-wait" aria-label={`ارسال مجدد تا ${fa(seconds)} ثانیهٔ دیگر`}>
					ارسال مجدد <bdi dir="ltr">{clock(seconds)}</bdi>
				</span>
			) : (
				<button type="button" className="rt-otp-resend-btn" disabled={disabled} onClick={onResend}>
					ارسال مجدد
				</button>
			)}
		</p>
	);
}

/** The main button, step by step (as in the reference video): «label ←» in the accent → the same
 * colour with a spinner «در حال بررسی کد…» → GREEN with a shield «تأیید شد». */
export function CodeButton({ phase, busy, disabled, label }: { phase: CodePhase; busy: boolean; disabled: boolean; label: string }) {
	const state = phase === "success" ? "done" : busy || phase === "verifying" ? "busy" : "idle";
	return (
		<button type="submit" className="bd-action rt-otp-btn" data-state={state} aria-busy={state === "busy" || undefined} disabled={disabled}>
			{state === "done" ? (
				<>
					<Icon name="shield-check" /> تأیید شد
				</>
			) : state === "busy" ? (
				<>
					<Icon name="loader-circle" className="bd-spin" /> در حال بررسی کد…
				</>
			) : (
				<>
					{label} <Icon name="arrow-left" />
				</>
			)}
		</button>
	);
}
