"use client";

import { useEffect, useRef, useState } from "react";

import Link from "next/link";
import { useRouter } from "next/navigation";

import Icon, { type IconName } from "../Icon";
import { fa } from "../format";
import { rememberInvite } from "../missions/pendingQr";
import { type InviteAbout, joinByInvite, useInviteAbout } from "../missions/mystery";
import { AppShell, LoadState, Notice, R } from "../ui";

import { gameErrorMessage } from "@/api/games/request";
import useAuthStore from "@/libs/stores/authStore";

import "../gm/builder/builder.css";

/** «ورود و شروع» was chosen on this invitation: after the sign-in it starts by itself (this tab). */
const GO_KEY = "bd-invite-go";

const CLOSED: Partial<Record<InviteAbout["state"], [IconName, string, string]>> = {
	not_published: ["hourglass", "هنوز آماده نیست", "سازنده هنوز این چالش را فعال نکرده است. کمی بعد همین لینک را دوباره باز کن."],
	paused: ["pause", "فعلاً متوقف است", "این چالش الان باز نیست. کمی بعد دوباره سر بزن."],
	expired: ["calendar-clock", "زمانش تمام شده", "این چالش به پایان رسیده و دیگر بازیکن تازه نمی‌پذیرد."],
	full: ["users", "ظرفیتش پر شده", "این چالش دیگر جای خالی ندارد."],
	archived: ["inbox", "دیگر باز نمی‌شود", "سازنده این چالش را بسته است."],
	empty: ["circle-alert", "هنوز مرحله‌ای ندارد", "این چالش آماده نیست."],
	invalid: ["circle-alert", "این لینک معتبر نیست", "لینک را دوباره از کسی که فرستاده بگیر."],
};

const NEEDS: Record<NonNullable<InviteAbout["needs"]>[number], [IconName, string]> = {
	place: ["map-pin", "باید به یک یا چند محل بروی."],
	location: ["smartphone", "موقعیت گوشی‌ات سنجیده می‌شود (اجازه‌اش را می‌پرسیم)."],
	camera: ["qr-code", "با دوربین گوشی یک QR را اسکن می‌کنی."],
};

/** A private game's invite link (/pwa/play/<token>), 2026-12-11: what it is, who sends it and what it
 * needs — before any sign-in. Playing needs an account (the game is kept on it), said before the start;
 * the sign-in comes back here and starts it. Someone already playing it goes straight in. */
export default function Play({ token }: { token: string }) {
	const { isLoggedIn } = useAuthStore();
	const { replace, push } = useRouter();
	const about = useInviteAbout(token);
	const notFound = (about.error as { response?: { status?: number } } | null)?.response?.status === 404;
	const info: InviteAbout | null = about.data?.result?.invite ?? (notFound ? { state: "invalid" } : null);
	const [busy, setBusy] = useState(false);
	const [problem, setProblem] = useState<string | null>(null);
	const started = useRef(false);

	const join = async () => {
		if (started.current) return;
		started.current = true;
		setBusy(true);
		setProblem(null);
		try {
			const { mystery } = await joinByInvite(token);
			replace(R.mystery(mystery.id));
		} catch (e) {
			started.current = false;
			setProblem(gameErrorMessage(e));
			setBusy(false);
		}
	};

	// Back from the sign-in that «ورود و شروع» opened, or already in this game: straight in.
	useEffect(() => {
		if (!isLoggedIn || !info || info.state !== "open") return;
		let go = false;
		try {
			go = sessionStorage.getItem(GO_KEY) === token;
			if (go) sessionStorage.removeItem(GO_KEY);
		} catch {
			// (storage blocked: the button is there)
		}
		if (go || info.playing) void join();
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [isLoggedIn, info?.state, info?.playing, token]);

	const signIn = () => {
		rememberInvite(token);
		try {
			sessionStorage.setItem(GO_KEY, token);
		} catch {
			// (the invitation page opens again after the sign-in; its button starts it)
		}
		push(R.login);
	};

	const closed = info ? CLOSED[info.state] : undefined;
	return (
		<AppShell nav="earn" title="دعوت به بازی" allowGuest>
			{!info ? <LoadState loading={about.isLoading} error={about.error} onRetry={about.refetch} /> : null}
			{info && closed ? (
				<section className="bd-panel gmb-invite" aria-labelledby="gmb-inv-h">
					<span className="gmb-invite-icon" aria-hidden="true">
						<Icon name={closed[0]} />
					</span>
					{info.title ? <p className="bd-muted gmb-invite-for">«{info.title}»</p> : null}
					<h2 id="gmb-inv-h">{closed[1]}</h2>
					<p>{closed[2]}</p>
					<Link className="bd-secondary" href={isLoggedIn ? R.home : R.landing}>
						صفحهٔ اصلی بردینو
					</Link>
				</section>
			) : null}
			{info && info.state === "upcoming" ? (
				<section className="bd-panel gmb-invite" aria-labelledby="gmb-inv-h">
					<span className="gmb-invite-icon" aria-hidden="true">
						<Icon name="calendar-clock" />
					</span>
					<h2 id="gmb-inv-h">{info.title}</h2>
					<p>{info.starts_at ? `این چالش از ${dateText(info.starts_at)} باز می‌شود. همین لینک را نگه دار.` : "این چالش هنوز شروع نشده است."}</p>
				</section>
			) : null}
			{info && info.state === "open" ? (
				<section className="bd-panel gmb-invite" aria-labelledby="gmb-inv-h">
					{info.cover ? <img className="gmb-invite-cover" src={info.cover} alt="" /> : null}
					<span className="bd-tag gmb-invite-tag">
						<Icon name="gift" /> یک چالش خصوصی{info.from ? ` از طرف ${info.from}` : " برای تو"}
					</span>
					<h2 id="gmb-inv-h">{info.title}</h2>
					{info.summary ? <p className="gmb-invite-summary">{info.summary}</p> : null}
					<ul className="gmb-invite-facts" aria-label="دربارهٔ این چالش">
						<li>
							<Icon name="flag" /> {fa(info.steps ?? 0)} مرحله؛ هر کدام بعد از قبلی باز می‌شود
						</li>
						{info.duration_minutes ? (
							<li>
								<Icon name="clock" /> حدود {fa(info.duration_minutes)} دقیقه
							</li>
						) : null}
						{(info.needs ?? []).map((n) => (
							<li key={n}>
								<Icon name={NEEDS[n][0]} /> {NEEDS[n][1]}
							</li>
						))}
						{info.coins ? (
							<li>
								<Icon name="coins" /> سکه جایزه دارد
							</li>
						) : null}
						{info.ends_at ? (
							<li>
								<Icon name="calendar-clock" /> تا {dateText(info.ends_at)} باز است
							</li>
						) : null}
					</ul>
					{isLoggedIn ? (
						<button type="button" className="bd-action gmb-invite-go" disabled={busy} aria-busy={busy} onClick={() => void join()}>
							{busy ? <Icon name="loader-circle" className="bd-spin" /> : <Icon name="play" />} {info.playing ? "ادامهٔ بازی" : "شروع بازی"}
						</button>
					) : (
						<div className="gmb-invite-account">
							<p>
								<Icon name="user-round" /> برای بازی کردن به یک حساب بردینو نیاز داری: با شمارهٔ موبایلت وارد شو (اگر حساب نداری، همان‌جا ساخته می‌شود). پیشرفتت روی
								حسابت می‌ماند و هر وقت خواستی ادامه می‌دهی. بعد از ورود، مستقیم به همین بازی برمی‌گردی.
							</p>
							<button type="button" className="bd-action gmb-invite-go" onClick={signIn}>
								<Icon name="log-in" /> ورود و شروع بازی
							</button>
						</div>
					)}
					{problem ? <Notice>{problem}</Notice> : null}
				</section>
			) : null}
		</AppShell>
	);
}

function dateText(iso: string) {
	return new Intl.DateTimeFormat("fa-IR", { month: "long", day: "numeric", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
}
