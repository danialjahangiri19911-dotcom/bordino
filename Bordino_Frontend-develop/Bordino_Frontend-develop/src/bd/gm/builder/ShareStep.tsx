"use client";

import type { ReactNode } from "react";

import Icon, { type IconName } from "../../Icon";
import { fa } from "../../format";
import { Notice } from "../../ui";
import type { Definition, GameFull } from "../api";
import { orderedProblems, placeOf } from "./flow";

type Phase = "fix" | "ready" | "review" | "changes" | "approved" | "live" | "paused" | "ended" | "archived";

/** Where the game is between «کامل کردن» and «فعال»: one of these at a time. */
export function phaseOf(g: GameFull, problems: Record<string, string>): Phase {
	const v = g.latest_version;
	if (g.status === "archived") return "archived";
	if (g.status === "expired" && v?.status !== "approved" && v?.status !== "submitted") return "ended";
	if (g.status === "submitted" || v?.status === "submitted") return "review";
	if (v?.status === "approved" && g.status !== "draft") return "approved";
	if (g.status === "paused") return "paused";
	if (g.status === "changes_requested" || g.status === "rejected") return "changes";
	if (g.status === "published" || g.status === "scheduled") return "live";
	return Object.keys(problems).length ? "fix" : "ready";
}

const TRACK: { key: string; label: string; icon: IconName }[] = [
	{ key: "complete", label: "کامل کردن", icon: "pencil" },
	{ key: "review", label: "بررسی بردینو", icon: "shield-check" },
	{ key: "activate", label: "فعال کردن", icon: "rocket" },
	{ key: "live", label: "باز برای دوستت", icon: "party-popper" },
];
const TRACK_AT: Record<Phase, number> = { fix: 0, ready: 0, changes: 0, review: 1, approved: 2, live: 3, paused: 3, ended: 3, archived: 3 };

/** Step 4 of a personal game (2026-12-11): what is left, Bordino's review, the creator activating it,
 * and its link and QR — the same from the first draft; they open the game once it is active. */
export default function ShareStep({
	game,
	d,
	summary,
	problems,
	locked,
	busy,
	message,
	onSubmit,
	onGo,
	onEdit,
	publish,
	share,
	live,
	more,
}: {
	game: GameFull;
	d: Definition;
	/** [label, value] rows: title, stages, access, time, the fee and the reward budget (separate rows). */
	summary: [string, string][];
	problems: Record<string, string>;
	locked: boolean;
	busy: boolean;
	message: ReactNode;
	onSubmit: () => void;
	onGo: (path: string) => void;
	onEdit: () => void;
	/** The approved version's activation (fee, edition, the confirm), as the editor does it. */
	publish: ReactNode;
	/** The link, its QR and their buttons. */
	share: ReactNode;
	/** A live game's tools: the SMS invitation, pause, players' answers. */
	live: ReactNode;
	more: ReactNode;
}) {
	const phase = phaseOf(game, problems);
	const at = TRACK_AT[phase];
	const v = game.latest_version;
	const list = orderedProblems(problems);
	const editedAfterApproval = v?.status === "approved" && game.status === "draft";
	return (
		<div className="gmb-share">
			<ol className="gmb-track" aria-label="وضعیت این چالش">
				{TRACK.map((s, i) => (
					<li key={s.key} data-state={i < at ? "done" : i === at ? "current" : "next"} aria-current={i === at ? "step" : undefined}>
						<Icon name={i < at ? "check" : s.icon} />
						<span>{s.label}</span>
						{i === at ? <span className="gmb-sr"> (همین حالا)</span> : null}
					</li>
				))}
			</ol>

			<dl className="bd-panel gmb-summary" aria-label="خلاصهٔ این چالش">
				{summary.map(([k, val]) => (
					<div key={k}>
						<dt>{k}</dt>
						<dd>{val}</dd>
					</div>
				))}
			</dl>

			{phase === "fix" ? (
				<section className="bd-panel gmb-status" aria-labelledby="gmb-fix-h">
					<h2 id="gmb-fix-h">
						<Icon name="circle-alert" /> قبل از ارسال، {fa(list.length)} مورد مانده
					</h2>
					<p className="bd-muted">روی هر مورد بزن تا همان‌جا باز شود.</p>
					<ul className="gmb-problems">
						{list.map(([path, msg]) => (
							<li key={path}>
								<button type="button" className="gmb-problem" onClick={() => onGo(path)}>
									<b>{placeOf(path, d, fa)}</b>
									<span>{msg}</span>
									<Icon name="chevron-left" />
								</button>
							</li>
						))}
					</ul>
				</section>
			) : null}

			{phase === "ready" ? (
				<section className="bd-panel gmb-status" aria-labelledby="gmb-ready-h">
					<h2 id="gmb-ready-h">
						<Icon name="circle-check" /> همه‌چیز کامل است
					</h2>
					<p>
						حالا بفرستش برای بررسی بردینو. معمولاً چند دقیقه طول می‌کشد؛ بعد از تأیید، <b>خودت</b> فعالش می‌کنی و لینک همان لحظه باز می‌شود.
					</p>
					<button type="button" className="bd-action" disabled={busy || locked} aria-busy={busy} onClick={onSubmit}>
						<Icon name="shield-check" /> {editedAfterApproval ? "فرستادن تغییرها برای بررسی" : "فرستادن برای بررسی"}
					</button>
				</section>
			) : null}

			{editedAfterApproval && (phase === "ready" || phase === "fix") ? (
				<section className="bd-panel gmb-status" aria-labelledby="gmb-approved-old-h">
					<h2 id="gmb-approved-old-h">
						<Icon name="badge-check" /> نسخهٔ {fa(v.number)} تأیید شده است
					</h2>
					{publish}
				</section>
			) : null}

			{phase === "review" ? (
				<section className="bd-panel gmb-status" aria-labelledby="gmb-review-h">
					<h2 id="gmb-review-h">
						<Icon name="hourglass" /> در حال بررسی بردینو
					</h2>
					<p>
						{v?.auto_approve_at && new Date(v.auto_approve_at).getTime() > Date.now()
							? "اگر نکته‌ای نباشد، چند لحظهٔ دیگر خودکار تأیید می‌شود. تا آن وقت چیزی را تغییر نده."
							: "بردینو در حال دیدن چالش توست. نتیجه را همین‌جا و با اعلان خبر می‌دهیم."}
					</p>
				</section>
			) : null}

			{phase === "changes" ? (
				<section className="bd-panel gmb-status" aria-labelledby="gmb-changes-h">
					<h2 id="gmb-changes-h">
						<Icon name="message-circle" /> {game.status === "rejected" ? "بردینو این نسخه را رد کرد" : "بردینو چند اصلاح خواسته"}
					</h2>
					{v?.review_note ? <Notice>پیام بردینو: {v.review_note}</Notice> : null}
					{list.length ? (
						<ul className="gmb-problems">
							{list.map(([path, msg]) => (
								<li key={path}>
									<button type="button" className="gmb-problem" onClick={() => onGo(path)}>
										<b>{placeOf(path, d, fa)}</b>
										<span>{msg}</span>
										<Icon name="chevron-left" />
									</button>
								</li>
							))}
						</ul>
					) : null}
					<div className="bd-actions">
						<button type="button" className="bd-secondary" onClick={onEdit}>
							<Icon name="pencil" /> برگرد به شخصی‌سازی
						</button>
						<button type="button" className="bd-action" disabled={busy || locked || !!list.length} onClick={onSubmit}>
							<Icon name="shield-check" /> فرستادن دوباره
						</button>
					</div>
				</section>
			) : null}

			{phase === "approved" ? (
				<section className="bd-panel gmb-status" aria-labelledby="gmb-approved-h">
					<h2 id="gmb-approved-h">
						<Icon name="badge-check" /> تأیید شد؛ هر وقت آماده بودی فعالش کن
					</h2>
					<p className="bd-muted">با فعال کردن، همین لینک و QR برای دوستت باز می‌شوند.</p>
					{publish}
				</section>
			) : null}

			{phase === "live" ? (
				<section className="bd-panel gmb-status" aria-labelledby="gmb-live-h">
					<h2 id="gmb-live-h">
						<Icon name="party-popper" /> {game.status === "scheduled" ? "فعال است و از زمان شروعش باز می‌شود" : "فعال است؛ لینک را بفرست"}
					</h2>
					{game.players ? (
						<p className="bd-muted">
							{fa(game.players)} نفر وارد شده‌اند و {fa(game.finished)} نفر تمامش کرده‌اند.
						</p>
					) : (
						<p className="bd-muted">هنوز کسی بازی نکرده است.</p>
					)}
					<details className="gmb-later">
						<summary>بعد از فعال شدن چیزی را عوض کرده‌ای؟</summary>
						<p className="bd-muted">تغییرها یک نسخهٔ تازه می‌سازند؛ بعد از تأیید بردینو جای نسخهٔ فعلی را می‌گیرند و همین لینک می‌ماند.</p>
						{list.length ? <p className="bd-muted">اول {fa(list.length)} مورد ناقص را کامل کن.</p> : null}
						<button type="button" className="bd-secondary" disabled={busy || locked || !!list.length} onClick={onSubmit}>
							<Icon name="shield-check" /> فرستادن نسخهٔ تازه برای بررسی
						</button>
					</details>
				</section>
			) : null}

			{phase === "paused" ? (
				<section className="bd-panel gmb-status" aria-labelledby="gmb-paused-h">
					<h2 id="gmb-paused-h">
						<Icon name="pause" /> متوقف است
					</h2>
					<p>{game.paused_by_admin ? "بردینو این چالش را متوقف کرده است. برای جزئیات با پشتیبانی تماس بگیر." : "تا دوباره بازش نکنی، لینک باز نمی‌شود."}</p>
				</section>
			) : null}

			{phase === "ended" || phase === "archived" ? (
				<section className="bd-panel gmb-status" aria-labelledby="gmb-ended-h">
					<h2 id="gmb-ended-h">
						<Icon name="inbox" /> {phase === "archived" ? "بایگانی شده" : "به پایان رسیده"}
					</h2>
					<p className="bd-muted">{phase === "archived" ? "لینک دیگر باز نمی‌شود. برای بازی دوباره، از آن یک کپی بساز." : "برای تمدید، زمان‌بندی را عوض کن و دوباره بفرست."}</p>
				</section>
			) : null}

			{message}

			<section className="bd-panel gmb-status" aria-labelledby="gmb-link-h">
				<h2 id="gmb-link-h">
					<Icon name="share-2" /> لینک و QR دعوت
				</h2>
				{phase !== "live" && phase !== "archived" ? (
					<p className="bd-muted">
						این لینک و QR از همین حالا ثابت‌اند و بعداً عوض نمی‌شوند؛ می‌توانی چاپشان کنی یا نگه داری. تا چالش فعال نشود، کسی که بازشان کند می‌بیند «هنوز آماده نیست».
					</p>
				) : null}
				{share}
			</section>
			{live}
			{more}
		</div>
	);
}
