"use client";

import { type FormEvent, useEffect, useRef, useState } from "react";

import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";

import { CodeTiles, useCodePhase } from "@/bd/CodeTiles";
import Icon from "@/bd/Icon";
import { styleClass, useBdStyle } from "@/bd/appearance";
import { Notice } from "@/bd/ui";

import { type OpsMe, errorText, ops, retryRevokes, saveSession, session } from "./client";
import { OPS } from "./Shell";

const DIGITS: Record<string, string> = { "۰": "0", "۱": "1", "۲": "2", "۳": "3", "۴": "4", "۵": "5", "۶": "6", "۷": "7", "۸": "8", "۹": "9" };
const latin = (s: string) => s.replace(/[۰-۹]/g, (c) => DIGITS[c] ?? c);

/** Sign in to «بردینو ادمین»: a staff member's phone, then the SMS code. */
export default function OpsLogin() {
	const st = styleClass(useBdStyle());
	const router = useRouter();
	const queryClient = useQueryClient();
	const [phone, setPhone] = useState("");
	const [code, setCode] = useState("");
	const [step, setStep] = useState<"phone" | "code">("phone");
	const [busy, setBusy] = useState(false);
	const [info, setInfo] = useState<string | null>(null);
	const [problem, setProblem] = useState<string | null>(null);
	// The code step animates as the player sign-in does (bd/CodeTiles.tsx), with 6 tiles.
	const { phase, begin, succeed, fail } = useCodePhase();
	const field = useRef<HTMLInputElement>(null);
	const done = phase === "success";
	useEffect(() => {
		document.title = "ورود | بردینو ادمین";
		if (session()?.access) router.replace(OPS.home);
		void retryRevokes(); // (a sign-out the server did not confirm yet)
	}, [router]);
	const send = async (e?: FormEvent) => {
		e?.preventDefault();
		setBusy(true);
		setProblem(null);
		try {
			const r = await ops<{ message: string }>("auth/send/", "POST", { phone: latin(phone) });
			setInfo(r.message);
			setStep("code");
		} catch (err) {
			setProblem(errorText(err));
		}
		setBusy(false);
	};
	const verify = async (e?: FormEvent, value = code) => {
		e?.preventDefault();
		if (busy || phase !== "idle" || value.length !== 6) return;
		setBusy(true);
		setProblem(null);
		begin();
		try {
			const r = await ops<{ tokens: { access: string; refresh: string }; me: OpsMe }>("auth/verify/", "POST", { phone: latin(phone), code: value });
			// (nothing cached from an earlier session on this device survives a new sign-in)
			queryClient.removeQueries({ queryKey: ["ops"] });
			saveSession({ ...r.tokens, me: r.me });
			// The tick is seen first, then the panel.
			succeed(() => router.replace(OPS.home));
		} catch (err) {
			// Red shake with the message, then the tiles clear and the keyboard is back.
			fail(
				() => {
					setProblem(errorText(err));
					setBusy(false);
				},
				() => {
					setCode("");
					field.current?.focus();
				},
			);
		}
	};
	return (
		<article className={`bd-product bd-app rt-product ${st} lay-1 bd-page ops-product ops-login`} aria-label="ورود به بردینو ادمین">
			<main className="bd-dash rt-content" id="main">
				<section className="bd-panel ops-login-card">
					<span className="bd-logomark ops-logomark" aria-hidden="true">
						ب
					</span>
					<h1>بردینو ادمین</h1>
					<div className="rt-otp-swap">
						<p className="bd-muted" data-show={!done ? "" : undefined} aria-hidden={done || undefined}>
							ورود کارکنان بردینو با کد پیامکی.
						</p>
						<p className="ops-login-done" data-show={done ? "" : undefined} aria-hidden={!done || undefined}>
							ورود <em>تأیید شد</em> — خوش آمدی!
						</p>
					</div>
					{step === "phone" ? (
						<form onSubmit={(e) => void send(e)}>
							<label className="rt-field gm-field">
								<span>شمارهٔ موبایل</span>
								<input dir="ltr" inputMode="tel" autoComplete="tel" placeholder="09121234567" value={phone} onChange={(e) => setPhone(e.target.value)} required />
							</label>
							<button type="submit" className="bd-action" disabled={busy || latin(phone).replace(/\D/g, "").length < 10}>
								{busy ? <Icon name="loader-circle" className="bd-spin" /> : <Icon name="message-circle" />} فرستادن کد
							</button>
						</form>
					) : (
						<form onSubmit={(e) => void verify(e)}>
							{info && !done ? <Notice tone="info">{info}</Notice> : null}
							<p className="ops-code-label">کد ۶ رقمی</p>
							<CodeTiles
								length={6}
								value={code}
								phase={phase}
								inputRef={field}
								readOnly={busy}
								label="کد ۶ رقمی"
								onType={(next) => {
									if (phase !== "idle") return;
									setCode(next);
									setProblem(null);
									// The whole code arrived (typed, pasted or offered from the SMS): send it.
									if (next.length === 6) void verify(undefined, next);
								}}
							/>
							<button type="submit" className="bd-action rt-otp-btn" data-state={done ? "done" : busy ? "busy" : "idle"} disabled={busy || code.length !== 6}>
								{done ? <Icon name="shield-check" /> : busy ? <Icon name="loader-circle" className="bd-spin" /> : <Icon name="log-in" />} {done ? "تأیید شد" : busy ? "در حال بررسی کد…" : "ورود"}
							</button>
							<div className="bd-actions">
								<button type="button" className="bd-text-btn" disabled={busy} onClick={() => void send()}>
									کد دوباره
								</button>
								<button
									type="button"
									className="bd-text-btn"
									onClick={() => {
										setStep("phone");
										setCode("");
										setInfo(null);
									}}
								>
									شمارهٔ دیگر
								</button>
							</div>
						</form>
					)}
					{problem ? <Notice>{problem}</Notice> : null}
				</section>
			</main>
		</article>
	);
}
