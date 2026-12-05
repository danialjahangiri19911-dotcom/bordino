"use client";

import { type FormEvent, useEffect, useRef, useState } from "react";

import { useRouter } from "next/navigation";

import Icon from "../Icon";
import { rememberInvite } from "../missions/pendingQr";
import { joinByCode } from "../missions/mystery";
import { AppShell, Notice, Panel, R } from "../ui";

import { gameErrorMessage } from "@/api/games/request";
import useAuthStore from "@/libs/stores/authStore";

const DIGITS: Record<string, string> = { "۰": "0", "۱": "1", "۲": "2", "۳": "3", "۴": "4", "۵": "5", "۶": "6", "۷": "7", "۸": "8", "۹": "9", "٠": "0", "١": "1", "٢": "2", "٣": "3", "٤": "4", "٥": "5", "٦": "6", "٧": "7", "٨": "8", "٩": "9" };
/** Pasted or typed (Persian, Arabic or Latin digits, spaces, dashes): only its digits. */
export const cleanCode = (raw: string) => raw.replace(/[۰-۹٠-٩]/g, (d) => DIGITS[d] ?? d).replace(/\D/g, "");

/**
 * «ورود به بازی خصوصی» (2026-12-05): the address of an SMS invitation. Nothing about any game is shown
 * here; the code opens its game through the same join as an invite link (and the same session after).
 * Signed out: the code is kept through the sign-in, then sent.
 */
export default function PlayByCode() {
	const { isLoggedIn } = useAuthStore();
	const { replace } = useRouter();
	const [code, setCode] = useState("");
	const [busy, setBusy] = useState(false);
	const [problem, setProblem] = useState<string | null>(null);
	const auto = useRef(false);

	const open = async (raw: string) => {
		const clean = cleanCode(raw);
		if (clean.length !== 10) {
			setProblem("این کد معتبر نیست. دوباره بررسیش کن.");
			return;
		}
		if (!isLoggedIn) {
			rememberInvite(`code:${clean}`);
			replace(R.login);
			return;
		}
		setBusy(true);
		setProblem(null);
		try {
			const { mystery } = await joinByCode(clean);
			replace(R.mystery(mystery.id));
		} catch (e) {
			setProblem(gameErrorMessage(e));
			setBusy(false);
		}
	};

	// Back from the sign-in with a kept code (/pwa/play?code=…): it is sent once.
	useEffect(() => {
		const kept = new URLSearchParams(window.location.search).get("code");
		if (!kept || auto.current) return;
		auto.current = true;
		setCode(kept);
		if (isLoggedIn) void open(kept);
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [isLoggedIn]);

	const submit = (e: FormEvent) => {
		e.preventDefault();
		void open(code);
	};

	return (
		<AppShell nav="earn" title="ورود به بازی خصوصی" allowGuest>
			<Panel title="ورود به بازی خصوصی">
				<form className="pc-form" onSubmit={submit}>
					<label className="rt-field">
						<span>کد بازی</span>
						<input
							value={code}
							inputMode="numeric"
							autoComplete="one-time-code"
							dir="ltr"
							maxLength={24}
							placeholder="۱۲۳۴۵۶۷۸۹۰"
							onChange={(e) => {
								setCode(e.target.value);
								setProblem(null);
							}}
						/>
					</label>
					<button type="submit" className="bd-action pc-go" disabled={busy || !code.trim()}>
						{busy ? <Icon name="loader-circle" className="bd-spin" /> : <Icon name="arrow-left" />} ورود به بازی
					</button>
					{problem ? <Notice>{problem}</Notice> : null}
				</form>
			</Panel>
		</AppShell>
	);
}
