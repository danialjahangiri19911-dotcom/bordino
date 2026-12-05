"use client";

import { type FormEvent, useState } from "react";

import Icon from "../Icon";
import { fa } from "../format";
import { EmptyState, LoadState, Notice, Panel } from "../ui";
import { type Playthrough, sendSmsInvite, useResponses, useSmsInvite } from "./api";

import { gameErrorMessage } from "@/api/games/request";

const when = (iso: string) => new Intl.DateTimeFormat("fa-IR", { month: "long", day: "numeric", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));

/**
 * «ارسال پیامکی با بردینو» (2026-12-05): a private game's invitation sent by Bordino's SMS line. The
 * preview is the exact message (from the server): the site's code-entry address and the game code,
 * nothing about the creator or the game. «ثبت شد» only once the provider took the request; a failure
 * keeps the number for another try, and the link stays there to copy.
 */
export function SmsInviteForm({ gameId }: { gameId: string }) {
	const info = useSmsInvite(gameId);
	const [phone, setPhone] = useState("");
	const [busy, setBusy] = useState(false);
	const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
	const i = info.data?.result;
	if (!i) return <LoadState loading={info.isLoading} error={info.error} onRetry={info.refetch} />;
	if (!i.available) return <Notice tone="info">بعد از انتشار بازی، دعوت پیامکی هم فعال می‌شه.</Notice>;
	const send = async (e: FormEvent) => {
		e.preventDefault();
		setBusy(true);
		setResult(null);
		try {
			await sendSmsInvite(gameId, phone.replace(/\s/g, ""));
			setResult({ ok: true, text: "درخواست ارسال پیامک ثبت شد." });
		} catch (err) {
			setResult({ ok: false, text: gameErrorMessage(err) });
		} finally {
			setBusy(false);
		}
	};
	return (
		<form className="gm-sms" onSubmit={send}>
			<label className="rt-field">
				<span>شماره موبایل گیرنده</span>
				<input value={phone} inputMode="tel" dir="ltr" maxLength={20} placeholder="09xxxxxxxxx" autoComplete="off" onChange={(e) => setPhone(e.target.value)} />
			</label>
			<small className="bd-muted">پیامک با سرشمارهٔ بردینو فرستاده می‌شه. اسم و شمارهٔ تو توی پیامک نمایش داده نمی‌شه.</small>
			<div className="gm-sms-preview">
				<b>پیش‌نمایش پیامک</b>
				<pre dir="rtl">{i.message}</pre>
			</div>
			{!i.configured ? <Notice>ارسال پیامکی هنوز روی بردینو راه نیفتاده؛ فعلاً لینک رو کپی کن و خودت بفرست.</Notice> : null}
			<button type="submit" className="bd-action" disabled={busy || !i.configured || !phone.trim()}>
				{busy ? <Icon name="loader-circle" className="bd-spin" /> : <Icon name="message-circle" />} ارسال دعوت
			</button>
			{result ? <Notice tone={result.ok ? "ok" : "warn"}>{result.text}</Notice> : null}
		</form>
	);
}

/** «پاسخ‌های بازیکن‌ها»: what each player of this private game submitted, one playthrough at a time. */
export function Responses({ gameId }: { gameId: string }) {
	const q = useResponses(gameId);
	const [open, setOpen] = useState<string | null>(null);
	const data = q.data?.result;
	return (
		<Panel title="پاسخ‌های بازیکن‌ها">
			<LoadState loading={q.isLoading} error={q.error} onRetry={q.refetch} />
			{data && !data.runs.length ? <EmptyState icon="inbox" title="هنوز پاسخی ثبت نشده." text="وقتی کسی بازی رو شروع کنه، جواب‌هاش اینجا میاد." /> : null}
			<ul className="gm-runs">
				{(data?.runs ?? []).map((r) => (
					<RunRow key={r.id} run={r} open={open === r.id} onToggle={() => setOpen(open === r.id ? null : r.id)} />
				))}
			</ul>
			{data?.runs.length ? (
				<button type="button" className="bd-text-btn" onClick={() => void q.refetch()}>
					<Icon name="refresh-cw" /> تازه کردن
				</button>
			) : null}
		</Panel>
	);
}

function RunRow({ run, open, onToggle }: { run: Playthrough; open: boolean; onToggle: () => void }) {
	return (
		<li className={`gm-run${open ? " gm-run-open" : ""}`}>
			<button type="button" className="gm-run-head" aria-expanded={open} onClick={onToggle}>
				<b>{run.player}</b>
				<span className={`bd-tag gm-run-${run.status}`}>{run.status === "finished" ? "تمام‌شده" : "در حال بازی"}</span>
				<small className="bd-muted">{when(run.last_at)}</small>
				<Icon name={open ? "chevron-left" : "chevron-down"} />
			</button>
			{open ? (
				<div className="gm-run-body">
					{run.answers.length ? (
						<ol>
							{run.answers.map((a) => (
								<li key={a.stage}>
									<small>
										مرحلهٔ {fa(a.stage)}
										{a.title ? ` · ${a.title}` : ""}
									</small>
									{a.question ? <p className="gm-run-q">{a.question}</p> : null}
									<p className="gm-run-a">{a.answer ?? "جوابی ثبت نشده (این بازی قبل از ثبت جواب‌ها انجام شده)."}</p>
								</li>
							))}
						</ol>
					) : (
						<p className="bd-muted">هنوز پاسخی ثبت نشده.</p>
					)}
					<div className="gm-run-reply">
						<b>پاسخ به دعوت</b>
						{run.invitation_reply ? (
							<p>
								{run.invitation_reply.answer ?? "جوابی ثبت نشده."} <small className="bd-muted">({when(run.invitation_reply.at)})</small>
							</p>
						) : (
							<p className="bd-muted">هنوز پاسخی به دعوت ثبت نشده.</p>
						)}
					</div>
					<small className="bd-muted">شروع: {when(run.started_at)}</small>
				</div>
			) : null}
		</li>
	);
}
