"use client";

import { useCallback, useEffect, useState } from "react";

import { APK_URL, updateUrl } from "./BackButton";
import Icon from "./Icon";
import { styleClass, useBdStyle } from "./appearance";

/**
 * «باید اپ رو به‌روز کنی» (2026-12-14). Inside the Android app (its user agent says «BordinoApp/1.9»,
 * «… Bazaar» for the Cafe Bazaar copy) the server's versions (/api/v1/app/version/, set in «بردینو
 * ادمین» › تنظیمات › اپ اندروید) decide:
 *   older than the minimum → a full-screen page in place of the app, until the new version is in;
 *   older than the newest  → a notice that «بعداً» puts off for 3 days (asked again for a newer one).
 * A browser, or a server that cannot be reached, changes nothing.
 */

type Versions = { latest: string | null; min: string | null; bazaar: { latest: string | null; min: string | null }; note: string };
type Needed = { have: string; want: string; note: string; bazaar: boolean };
export type AppUpdateState = { kind: "ok" } | ({ kind: "required" } & Needed) | ({ kind: "available" } & Needed);

const CACHE = "bd-app-versions";
const SNOOZE = "bd-app-update-soft";
const FRESH_MS = 10 * 60 * 1000; // read the versions again after this long (each start, and on coming back)
const SNOOZE_MS = 3 * 24 * 3600 * 1000;

/** «1.10» > «1.9»: compares number by number. */
export function compareVersions(a: string, b: string): number {
	const x = a.split(".").map(Number);
	const y = b.split(".").map(Number);
	for (let i = 0; i < Math.max(x.length, y.length); i++) {
		const d = (x[i] ?? 0) - (y[i] ?? 0);
		if (d) return d < 0 ? -1 : 1;
	}
	return 0;
}

/** This app's version and where it came from, or null in a browser. */
export function appBuild(ua = typeof navigator === "undefined" ? "" : navigator.userAgent): { version: string; bazaar: boolean } | null {
	const m = /BordinoApp\/(\d+(?:\.\d+){0,2})( Bazaar)?/.exec(ua);
	return m ? { version: m[1], bazaar: !!m[2] } : null;
}

async function readVersions(force: boolean): Promise<Versions | null> {
	try {
		const kept = JSON.parse(sessionStorage.getItem(CACHE) || "null") as { at: number; v: Versions } | null;
		if (!force && kept && Date.now() - kept.at < FRESH_MS) return kept.v;
	} catch {
		// no storage: ask the server
	}
	try {
		// (no sign-in sent: an expired one must never stand between the player and this answer)
		const r = await fetch("/api/v1/app/version/", { cache: "no-store", credentials: "omit" });
		if (!r.ok) return null;
		const j = await r.json();
		const v = (j?.result ?? j) as Versions;
		if (!v || typeof v !== "object" || !v.bazaar) return null;
		try {
			sessionStorage.setItem(CACHE, JSON.stringify({ at: Date.now(), v }));
		} catch {
			// kept for this read only
		}
		return v;
	} catch {
		return null;
	}
}

function decide(v: Versions, build: { version: string; bazaar: boolean }): AppUpdateState {
	const pair = build.bazaar ? v.bazaar : v;
	const note = (v.note || "").trim();
	if (pair.min && compareVersions(build.version, pair.min) < 0)
		return { kind: "required", have: build.version, want: pair.latest && compareVersions(pair.latest, pair.min) > 0 ? pair.latest : pair.min, note, bazaar: build.bazaar };
	if (pair.latest && compareVersions(build.version, pair.latest) < 0) return { kind: "available", have: build.version, want: pair.latest, note, bazaar: build.bazaar };
	return { kind: "ok" };
}

export function useAppUpdate() {
	const [state, setState] = useState<AppUpdateState>({ kind: "ok" });
	const check = useCallback(async (force = false) => {
		const build = appBuild();
		if (!build) return;
		const v = await readVersions(force);
		if (v) setState(decide(v, build));
	}, []);
	useEffect(() => {
		void check();
		const again = () => document.visibilityState === "visible" && void check();
		document.addEventListener("visibilitychange", again);
		return () => document.removeEventListener("visibilitychange", again);
	}, [check]);
	return { state, check };
}

/** «1.10» → «۱٫۱۰» (digit by digit: as a number it would read 1.1). */
const faVersion = (v: string) => v.replace(/\d/g, (d) => "۰۱۲۳۴۵۶۷۸۹"[Number(d)]).replace(/\./g, "٫");

/** In place of the app: the version it needs, the one button that gets it, and nothing else. */
export function RequiredUpdatePage({ state, onCheck }: { state: Extract<AppUpdateState, { kind: "required" }>; onCheck: () => Promise<void> }) {
	const st = styleClass(useBdStyle());
	const [checking, setChecking] = useState(false);
	return (
		<main className={`bd-product ${st} bd-update-page`} role="alertdialog" aria-modal="true" aria-labelledby="bd-update-title" aria-describedby="bd-update-text">
			<div className="bd-update-card">
				<span className="bd-update-icon" aria-hidden="true">
					<Icon name="download" />
				</span>
				<h1 id="bd-update-title">باید اپ رو به‌روز کنی</h1>
				<p id="bd-update-text">
					این نسخهٔ بردینو ({faVersion(state.have)}) دیگه کار نمی‌کنه. برای ادامه، نسخهٔ {faVersion(state.want)} رو نصب کن؛ روی همین نسخه نصب می‌شه و حساب و
					سکه‌هات سر جاشون می‌مونن.
				</p>
				{state.note ? <p className="bd-update-note">{state.note}</p> : null}
				<a className="bd-action bd-update-go" href={updateUrl()}>
					<Icon name="download" /> {state.bazaar ? "به‌روزرسانی از کافه‌بازار" : "دریافت نسخهٔ تازه"}
				</a>
				<button
					type="button"
					className="bd-text-btn bd-update-again"
					aria-busy={checking}
					onClick={async () => {
						setChecking(true);
						await onCheck();
						setChecking(false);
					}}
				>
					<Icon name={checking ? "loader-circle" : "refresh-cw"} className={checking ? "bd-spin" : undefined} /> نصبش کردم، دوباره بررسی کن
				</button>
				{state.bazaar ? null : (
					<small className="bd-muted bd-update-help">
						اگه دانلود شروع نشد، این نشانی رو در مرورگر گوشی باز کن:
						<br />
						<bdi dir="ltr">{APK_URL.replace(/^https?:\/\//, "")}</bdi>
					</small>
				)}
			</div>
		</main>
	);
}

/** A newer version that is not required yet: «دریافت» or «بعداً» (3 days; a newer version asks again). */
export function UpdateAvailableSheet({ state }: { state: Extract<AppUpdateState, { kind: "available" }> }) {
	const st = styleClass(useBdStyle());
	const key = `${SNOOZE}:${state.want}`;
	const [open, setOpen] = useState(false);
	useEffect(() => {
		let snoozed = false;
		try {
			snoozed = Date.now() - Number(localStorage.getItem(key) || 0) < SNOOZE_MS;
		} catch {
			// no storage: ask
		}
		setOpen(!snoozed);
	}, [key]);
	if (!open) return null;
	const later = () => {
		try {
			localStorage.setItem(key, String(Date.now()));
		} catch {
			// asked again next time
		}
		setOpen(false);
	};
	return (
		<div className="bd-sheet-backdrop" role="presentation" onClick={(e) => e.target === e.currentTarget && later()}>
			<div className={`bd-product ${st} bd-sheet bd-leave`} role="alertdialog" aria-modal="true" aria-labelledby="bd-update-soft-title" onKeyDown={(e) => e.key === "Escape" && later()}>
				<p className="bd-leave-title" id="bd-update-soft-title">
					نسخهٔ تازهٔ بردینو ({faVersion(state.want)}) اومده
				</p>
				<p className="bd-leave-text">
					{state.note || "نسخهٔ تازه رو نصب کن تا همه‌چیز بهتر کار کنه."} روی همین نسخه نصب می‌شه و حساب و سکه‌هات سر جاشون می‌مونن.
				</p>
				<a className="bd-sheet-item bd-sheet-danger" href={updateUrl()} onClick={later}>
					{state.bazaar ? "به‌روزرسانی از کافه‌بازار" : "دریافت نسخهٔ تازه"}
				</a>
				<button type="button" className="bd-sheet-item bd-sheet-cancel" onClick={later} autoFocus>
					بعداً
				</button>
			</div>
		</div>
	);
}
