"use client";

import { useEffect, useRef, useState } from "react";

import { useRouter } from "next/navigation";

import { CodeButton, CodeTiles, ResendLine, useCodePhase } from "../CodeTiles";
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

/** The server's OTP_LENGTH (main_app/settings.py, default 4; prod does not override it). */
const OTP_LENGTH = 4;

/* The animated code step: bd/CodeTiles.tsx (from the caffemenu sign-in, 2026-11-28). */

export default function Otp() {
	const { push, replace } = useRouter();
	const { phone_number, markOtpSent, getOtpRemaining } = useRegisterPhoneNumberStore();
	const { login, userAlreadyExist, isLoggedIn } = useAuthStore();
	const { setUser } = useUserStore();
	const { resendOtp } = useResendOtp();
	const { counter, resetCounter, startFrom } = useCounter();
	const [code, setCode] = useState("");
	const { phase, begin, succeed, fail, holdLeft } = useCodePhase();
	const [referral, setReferral] = useState("");
	const [showReferral, setShowReferral] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [info, setInfo] = useState<string | null>(null);
	const [signedIn, setSignedIn] = useState(false);
	const field = useRef<HTMLInputElement>(null);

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
		const wait = holdLeft();
		if (wait <= 0) {
			go();
			return undefined;
		}
		const t = window.setTimeout(go, wait);
		return () => window.clearTimeout(t);
	}, [profile?.result, isLoggedIn, phase, holdLeft, replace, setUser]);

	// A wrong code: the red shake with the message, then the tiles clear and the keyboard is back.
	const failed = (message: string) =>
		fail(
			() => setError(message),
			() => {
				setCode("");
				field.current?.focus();
			},
		);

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
			succeed();
		},
		onError: (e) => failed(authErrorMessage(e)),
	});

	const submit = (value: string) => {
		// (the button stays bright as in the reference video: tapped early, it hands the keyboard back)
		if (value.length !== OTP_LENGTH) {
			field.current?.focus();
			return;
		}
		if (isSending || signedIn || phase !== "idle" || !phone_number) return;
		setError(null);
		setInfo(null);
		begin();
		submitHandler({
			phone_number,
			otp: value,
			...(!userAlreadyExist && referral.trim() ? { referral_code: referral.trim() } : {}),
		});
	};

	const type = (next: string) => {
		if (phase !== "idle") return;
		setCode(next);
		setError(null);
		// The whole code arrived (typed, pasted or offered by the phone from the SMS): send it.
		if (next.length === OTP_LENGTH && !showReferral) submit(next);
	};
	const busy = phase === "verifying" || phase === "success" || signedIn;
	const done = phase === "success";
	const resend = () =>
		resendOtp(phone_number, {
			onSuccess: () => {
				markOtpSent(phone_number);
				resetCounter();
				setCode("");
				setError(null);
				setInfo("کد تازه فرستاده شد.");
			},
			onError: (e) => setError(authErrorMessage(e)),
		});

	return (
		<AuthShell title="تأیید کد ورود">
			{/* One card, everything centred, laid out as the owner's reference video (2026-11-29): icon,
			    heading, tiles, «ارسال مجدد» with its timer, then the button. */}
			<div className="rt-auth bd-panel rt-otp-card">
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
					<CodeTiles length={OTP_LENGTH} value={code} phase={phase} onType={type} inputRef={field} readOnly={busy} />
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
					{!userAlreadyExist && showReferral ? (
						<label className="rt-field">
							<span>کد معرف (اختیاری)</span>
							<input type="text" dir="ltr" value={referral} onChange={(event) => setReferral(event.target.value)} />
						</label>
					) : null}
					<ResendLine seconds={counter} disabled={busy} onResend={resend} />
					<CodeButton phase={phase} busy={busy} disabled={busy || isSending} label="تأیید و ادامه" />
				</form>
				<div className="rt-otp-more">
					<button type="button" className="bd-text-btn rt-otp-edit" onClick={() => push(R.login)}>
						ویرایش شمارهٔ همراه
					</button>
					{!userAlreadyExist && !showReferral ? (
						<button type="button" className="bd-text-btn rt-otp-edit" onClick={() => setShowReferral(true)}>
							کد معرف داری؟
						</button>
					) : null}
				</div>
			</div>
		</AuthShell>
	);
}
