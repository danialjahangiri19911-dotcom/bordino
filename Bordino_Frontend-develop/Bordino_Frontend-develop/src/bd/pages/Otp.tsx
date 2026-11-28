"use client";

import { type CSSProperties, useEffect, useRef, useState } from "react";

import { useRouter } from "next/navigation";

import Icon from "../Icon";
import { fa } from "../format";
import { AuthShell, R } from "../ui";
import { takeDestination } from "../afterLogin";

import useGetCustomerProfile from "@/api/customer/hooks/useGetCustomerProfile";
import { authErrorMessage } from "@/api/login/errorMessage";
import useResendOtp from "@/api/login/hooks/useResendOtp";
import type { LoginApiDataResponse } from "@/api/login/types/loginType";
import { AUTH_URLS } from "@/api/urls";
import useMutate from "@/libs/http/useMutate";
import useAuthStore from "@/libs/stores/authStore";
import { useRegisterPhoneNumberStore } from "@/libs/stores/useUerRegisterPhoneNumber";
import useUserStore from "@/libs/stores/userStore";
import useCounter from "@/libs/uiHooks/useCounter";
import { persianNumberConverter } from "@/libs/utils/persianNumberConverter";

/** The server's OTP_LENGTH (main_app/settings.py, default 4; prod does not override it). */
const OTP_LENGTH = 4;

/*
 * The animated code step, from the caffemenu sign-in (components/glass-otp.tsx, 2026-11-28) in this
 * app's own colours and shapes:
 *   typing     four tiles; the next empty one glows (accent) and blinks a caret
 *   verifying  the tiles leave the row and orbit the centre while the server checks
 *   success    they collapse into one tile, a green ring pulses out, a check is drawn
 *   error      the row snaps back and shakes red, then clears for another try
 * Each state is held long enough to be seen (a 60 ms answer would flash past as a glitch).
 */
type Phase = "idle" | "verifying" | "success" | "error";
const MIN_VERIFY_MS = 900; // one orbit
const SUCCESS_MS = 1150; // collapse + ring + check, before the page moves on
const ERROR_MS = 650; // the shake, then back to typing
const reducedMotion = () => typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

export default function Otp() {
	const { push, replace } = useRouter();
	const { phone_number, markOtpSent, getOtpRemaining } = useRegisterPhoneNumberStore();
	const { login, userAlreadyExist, isLoggedIn } = useAuthStore();
	const { setUser } = useUserStore();
	const { resendOtp } = useResendOtp();
	const { counter, resetCounter, startFrom } = useCounter();
	const [code, setCode] = useState("");
	const [phase, setPhase] = useState<Phase>("idle");
	const [focused, setFocused] = useState(false);
	const [referral, setReferral] = useState("");
	const [showReferral, setShowReferral] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [info, setInfo] = useState<string | null>(null);
	const [signedIn, setSignedIn] = useState(false);
	const field = useRef<HTMLInputElement>(null);
	const startedAt = useRef(0);
	const successAt = useRef(0);
	const timers = useRef<number[]>([]);
	const later = (ms: number, run: () => void) => {
		timers.current.push(window.setTimeout(run, Math.max(0, ms)));
	};
	useEffect(() => () => timers.current.forEach((t) => window.clearTimeout(t)), []);

	useEffect(() => {
		if (!phone_number) replace(R.login);
		else startFrom(getOtpRemaining(phone_number));
	}, [phone_number, replace, startFrom, getOtpRemaining]);

	// Signed in: where to go depends on the profile (a new player completes it first).
	const { data: profile, error: profileError, refetch: refetchProfile, isLoading: profileLoading } = useGetCustomerProfile();
	// Just signed in here: the tick is seen first (the profile loads meanwhile).
	useEffect(() => {
		const p = profile?.result;
		if (!p || !isLoggedIn || phase === "verifying") return;
		const go = () => {
			setUser({
				id: p.id,
				username: p.username ?? "",
				gender: p.gender,
				birthdate: p.birthdate ?? "",
				phoneNumber: p.phone_number ?? "",
				image_url: p.image_url ?? "",
				registrationStep: p.registration_step ?? "",
			});
			// A new player completes the profile first (the remembered page waits for the end of it).
			replace(p.registration_step === "ProfileSetup" ? R.onboarding : (takeDestination() ?? R.home));
		};
		const wait = phase === "success" ? (reducedMotion() ? 300 : SUCCESS_MS) - (Date.now() - successAt.current) : 0;
		if (wait <= 0) {
			go();
			return undefined;
		}
		const t = window.setTimeout(go, wait);
		return () => window.clearTimeout(t);
	}, [profile?.result, isLoggedIn, phase, replace, setUser]);

	const failed = (message: string) => {
		const reduced = reducedMotion();
		later((reduced ? 0 : 450) - (Date.now() - startedAt.current), () => {
			setError(message);
			setPhase("error");
			// The shake plays with the digits still shown; then they clear and the keyboard is back.
			later(reduced ? 400 : ERROR_MS, () => {
				setPhase("idle");
				setCode("");
				field.current?.focus();
			});
		});
	};

	const { submitHandler, isSending } = useMutate<LoginApiDataResponse, { phone_number: string; otp: string; referral_code?: string }>({
		url: AUTH_URLS.LOGIN,
		hasHeader: false,
		onSuccess: (data) => {
			const tokens = data?.result?.tokens;
			if (!tokens) {
				failed("ورود انجام نشد؛ دوباره تلاش کن.");
				return;
			}
			// The code is used up: the form stays locked while the profile loads (no second post).
			setSignedIn(true);
			login(tokens.access_token, tokens.refresh_token);
			later((reducedMotion() ? 0 : MIN_VERIFY_MS) - (Date.now() - startedAt.current), () => {
				successAt.current = Date.now();
				setPhase("success");
			});
		},
		onError: (e) => failed(authErrorMessage(e)),
	});

	const submit = (value: string) => {
		if (value.length !== OTP_LENGTH || isSending || signedIn || phase !== "idle" || !phone_number) return;
		setError(null);
		setInfo(null);
		startedAt.current = Date.now();
		setPhase("verifying");
		submitHandler({
			phone_number,
			otp: value,
			...(!userAlreadyExist && referral.trim() ? { referral_code: referral.trim() } : {}),
		});
	};

	// One real field under the tiles (SMS autofill, paste, screen readers work as on a plain field);
	// Persian and Arabic digits become ASCII.
	const type = (text: string) => {
		if (phase !== "idle") return;
		const next = persianNumberConverter(text).replace(/\D/g, "").slice(0, OTP_LENGTH);
		setCode(next);
		setError(null);
		// The whole code arrived (typed, pasted or offered by the phone from the SMS): send it.
		if (next.length === OTP_LENGTH && !showReferral) submit(next);
	};
	const keepCaretAtEnd = () => {
		const el = field.current;
		if (el && (el.selectionStart !== el.value.length || el.selectionEnd !== el.value.length)) el.setSelectionRange(el.value.length, el.value.length);
	};
	const busy = phase === "verifying" || phase === "success" || signedIn;
	const done = phase === "success";
	const active = focused && phase === "idle" && code.length < OTP_LENGTH ? code.length : -1;

	return (
		<AuthShell title="تأیید کد ورود">
			<div className="rt-auth">
				<span className="rt-auth-symbol" data-done={done ? "" : undefined}>
					<Icon name={done ? "shield-check" : "message-square-lock"} />
				</span>
				<div className="rt-otp-swap">
					<div data-show={!done ? "" : undefined} aria-hidden={done || undefined}>
						<h2>کد ورود را وارد کن</h2>
						<p>
							کد {fa(OTP_LENGTH)}رقمی پیامک‌شده به <bdi dir="ltr">0{phone_number}</bdi> را وارد کن.
						</p>
					</div>
					<div data-show={done ? "" : undefined} aria-hidden={!done || undefined}>
						<p className="rt-otp-done-title">
							ورود <em>تأیید شد</em>
						</p>
						<p>خوش آمدی!</p>
					</div>
				</div>
				<form
					noValidate
					onSubmit={(event) => {
						event.preventDefault();
						submit(code);
					}}
				>
					<div className="rt-otp-stage" data-phase={phase} dir="ltr">
						<input
							ref={field}
							className="rt-otp-input"
							type="text"
							inputMode="numeric"
							pattern="[0-9]*"
							autoComplete="one-time-code"
							name="one-time-code"
							dir="ltr"
							aria-label={`کد ${fa(OTP_LENGTH)} رقمی`}
							aria-invalid={phase === "error" || undefined}
							value={code}
							readOnly={busy}
							autoFocus
							onChange={(event) => type(event.target.value)}
							onFocus={() => {
								setFocused(true);
								keepCaretAtEnd();
							}}
							onBlur={() => setFocused(false)}
							onSelect={keepCaretAtEnd}
							onClick={keepCaretAtEnd}
						/>
						<div className="rt-otp-orbit" aria-hidden="true">
							{Array.from({ length: OTP_LENGTH }, (_, i) => {
								const deg = (360 / OTP_LENGTH) * i;
								const rad = (deg * Math.PI) / 180;
								const style = {
									"--i": i,
									"--col": i - (OTP_LENGTH - 1) / 2,
									"--rot": `${deg}deg`,
									"--ox": `${(Math.sin(rad) * 40).toFixed(2)}px`,
									"--oy": `${(-Math.cos(rad) * 40).toFixed(2)}px`,
								} as CSSProperties;
								const d = code[i];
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
							{phase === "verifying" ? "در حال بررسی کد…" : done ? "کد تأیید شد" : ""}
						</span>
					</div>
					{error ? (
						<p className="au-error" role="alert">
							{error}
						</p>
					) : null}
					{signedIn && profileError ? (
						<p className="au-error" role="alert">
							وارد شدی، ولی اطلاعات حسابت بارگذاری نشد.{" "}
							<button type="button" className="bd-text-btn" disabled={profileLoading} onClick={() => void refetchProfile()}>
								تلاش دوباره
							</button>
						</p>
					) : null}
					{info ? <p role="status">{info}</p> : null}
					{!userAlreadyExist ? (
						showReferral ? (
							<label className="rt-field">
								<span>کد معرف (اختیاری)</span>
								<input type="text" dir="ltr" value={referral} onChange={(event) => setReferral(event.target.value)} />
							</label>
						) : (
							<button type="button" className="bd-text-btn" onClick={() => setShowReferral(true)}>
								کد معرف داری؟
							</button>
						)
					) : null}
					<button type="submit" className="bd-action rt-otp-btn" data-state={done ? "done" : busy ? "busy" : "idle"} aria-busy={phase === "verifying" || undefined} disabled={code.length !== OTP_LENGTH || busy || isSending}>
						{done ? (
							<>
								<Icon name="shield-check" /> تأیید شد
							</>
						) : busy ? (
							<>
								<Icon name="loader-circle" className="bd-spin" /> در حال بررسی کد…
							</>
						) : (
							"تأیید و ادامه"
						)}
					</button>
				</form>
				<button type="button" className="bd-text-btn" onClick={() => push(R.login)}>
					ویرایش شمارهٔ همراه
				</button>
				{counter > 0 ? (
					<p className="bd-muted" aria-live="polite">
						ارسال دوباره تا {fa(counter)} ثانیهٔ دیگر
					</p>
				) : (
					<button
						type="button"
						className="bd-text-btn"
						onClick={() =>
							resendOtp(phone_number, {
								onSuccess: () => {
									markOtpSent(phone_number);
									resetCounter();
									setCode("");
									setError(null);
									setInfo("کد تازه فرستاده شد.");
								},
								onError: (e) => setError(authErrorMessage(e)),
							})
						}
					>
						ارسال مجدد کد
					</button>
				)}
			</div>
		</AuthShell>
	);
}
