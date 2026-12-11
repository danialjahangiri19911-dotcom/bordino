"use client";

import { useEffect, useRef, useState } from "react";

import Icon from "../../Icon";
import { fa } from "../../format";
import { LocationError, currentPosition } from "../../missions/mystery";
import { Notice } from "../../ui";
import { type Definition, STAGE_LABEL, type Stage, previewStage } from "../api";
import { answerOf } from "./flow";

import { gameErrorMessage } from "@/api/games/request";

type Result = { ok: boolean; message: string; coupon?: string };

/** Step 3 (2026-12-11): the game as the player meets it — its start, each stage, its ending — with every
 * answer checked by the server as the real game would, and nothing recorded, paid or sent. Controls only
 * the creator has here («نشان دادن جواب», «رد شدن») are marked as theirs. `only`: one stage. */
export default function TestStep({
	gameId,
	d,
	only,
	onEdit,
	onWhole,
	onNext,
}: {
	gameId: string;
	d: Definition;
	only: string | null;
	onEdit: (stageId: string | null) => void;
	onWhole: () => void;
	onNext: () => void;
}) {
	const single = only ? d.stages.findIndex((s) => s.id === only) : -1;
	// -1: the start; stages.length: the ending
	const [at, setAt] = useState(single >= 0 ? single : -1);
	const heading = useRef<HTMLHeadingElement>(null) as React.RefObject<HTMLHeadingElement>;
	useEffect(() => setAt(single >= 0 ? single : -1), [single]);
	useEffect(() => heading.current?.focus(), [at]);
	const go = (i: number) => setAt(single >= 0 && i !== single ? d.stages.length : i);
	const stage = at >= 0 ? d.stages[at] : undefined;

	return (
		<div className="gmb-test">
			<Notice tone="info">
				امتحان: هر جواب را سرور همان‌طور می‌سنجد که در بازی واقعی، ولی هیچ چیز ثبت یا پرداخت نمی‌شود و بازی برای کسی فرستاده نمی‌شود. آخرین تغییرهای ذخیره‌شده امتحان
				می‌شوند.
			</Notice>
			<div className="gmb-test-stage bd-panel" aria-live="off">
				{at === -1 ? (
					<div className="gmb-play">
						<h2 ref={heading} tabIndex={-1}>
							{d.title || "بازی بی‌نام"}
						</h2>
						{d.presenter ? <small className="bd-muted">از طرف {d.presenter}</small> : null}
						{d.story ? <p className="gmb-play-text">{d.story}</p> : <Notice>متن شروع خالی است.</Notice>}
						<button type="button" className="bd-action" onClick={() => go(0)} disabled={!d.stages.length}>
							شروع <Icon name="arrow-left" />
						</button>
						{!d.stages.length ? <Notice>هنوز مرحله‌ای نساخته‌ای.</Notice> : null}
					</div>
				) : stage ? (
					<StageTest key={`${stage.id}-${at}`} gameId={gameId} d={d} stage={stage} n={at + 1} headingRef={heading} onPassed={() => go(at + 1)} onEdit={() => onEdit(stage.id)} />
				) : single >= 0 ? (
					<div className="gmb-play">
						<h2 ref={heading} tabIndex={-1}>
							امتحان این مرحله تمام شد
						</h2>
						<div className="bd-actions">
							<button type="button" className="bd-action" onClick={() => onEdit(only)}>
								<Icon name="pencil" /> برگرد به همین مرحله
							</button>
							<button type="button" className="bd-secondary" onClick={onWhole}>
								امتحان کل بازی
							</button>
						</div>
					</div>
				) : (
					<div className="gmb-play gmb-play-end">
						<Icon name="party-popper" />
						<h2 ref={heading} tabIndex={-1}>
							پایان
						</h2>
						{d.completion_message ? <p className="gmb-play-text gmb-play-ending">{d.completion_message}</p> : <Notice>پیام پایانی خالی است؛ در «شخصی‌سازی» بنویسش.</Notice>}
						<span className="gmb-play-secondary" aria-disabled="true" title="در بازی واقعی، به «ساخت چالش» می‌رود">
							تو هم برای دوستت بساز
						</span>
						<div className="bd-actions">
							<button type="button" className="bd-secondary" onClick={() => setAt(-1)}>
								<Icon name="rotate-ccw" /> از اول
							</button>
							<button type="button" className="bd-action" onClick={onNext}>
								بعدی: آماده‌سازی برای ارسال <Icon name="arrow-left" />
							</button>
						</div>
					</div>
				)}
			</div>
			<div className="gmb-test-foot">
				<button type="button" className="bd-text-btn" onClick={() => onEdit(stage?.id ?? null)}>
					<Icon name="pencil" /> برگرد به شخصی‌سازی
				</button>
				{single < 0 ? (
					<button type="button" className="bd-text-btn" onClick={onNext}>
						بدون امتحان کامل، برو به ارسال <Icon name="arrow-left" />
					</button>
				) : null}
			</div>
		</div>
	);
}

function StageTest({
	gameId,
	d,
	stage: s,
	n,
	headingRef,
	onPassed,
	onEdit,
}: {
	gameId: string;
	d: Definition;
	stage: Stage;
	n: number;
	headingRef: React.RefObject<HTMLHeadingElement>;
	onPassed: () => void;
	onEdit: () => void;
}) {
	const t = s.type;
	const [text, setText] = useState("");
	const [hints, setHints] = useState(0);
	const [busy, setBusy] = useState(false);
	const [result, setResult] = useState<Result | null>(null);
	const [shown, setShown] = useState(false);
	const answer = answerOf(s);
	const typed = t === "question" || t === "puzzle" || t === "staff";
	const picks = t === "choice" || t === "reveal";
	const canSkip = !!d.skip_after_hint && (t === "question" || t === "choice") && hints > 0;
	const check = async (extra: Record<string, unknown> = {}, given = text) => {
		setBusy(true);
		try {
			const r = await previewStage(gameId, { stage: s.id, answer: given, code: given, ...extra });
			setResult(r);
		} catch (e) {
			setResult({ ok: false, message: e instanceof LocationError ? e.message : gameErrorMessage(e) });
		} finally {
			setBusy(false);
		}
	};
	return (
		<div className="gmb-play">
			<div className="gmb-play-progress">
				<span>
					مرحلهٔ {fa(n)} از {fa(d.stages.length)}، {STAGE_LABEL[t]}
				</span>
				<span className="gmb-bar" aria-hidden="true">
					<span style={{ inlineSize: `${(100 * (n - 1)) / Math.max(1, d.stages.length)}%` }} />
				</span>
			</div>
			<h2 ref={headingRef} tabIndex={-1}>
				{s.title || `مرحلهٔ ${fa(n)}`}
			</h2>
			{s.text ? <p className="gmb-play-text">{s.text}</p> : null}
			{s.image ? <img className="my-clue-image" src={`/media/${s.image}`} alt="" /> : null}
			{s.question ? (
				<p className="gmb-play-q" id={`gmb-q-${s.id}`}>
					{s.question}
				</p>
			) : null}
			{picks ? (
				<div className="gmb-play-options" role="group" aria-labelledby={s.question ? `gmb-q-${s.id}` : undefined}>
					{s.options.filter(Boolean).map((o) => (
						<button
							key={o}
							type="button"
							className="bd-secondary"
							aria-pressed={text === o}
							disabled={busy || !!result?.ok}
							onClick={() => {
								setText(o);
								void check({}, o);
							}}
						>
							{o}
						</button>
					))}
				</div>
			) : null}
			{typed ? (
				<form
					className="gmb-play-answer"
					onSubmit={(e) => {
						e.preventDefault();
						if (text.trim()) void check();
					}}
				>
					<label>
						<span className="gmb-sr">{t === "staff" ? "کد کارکنان" : "جواب"}</span>
						<input
							value={text}
							disabled={!!result?.ok}
							onChange={(e) => setText(e.target.value)}
							placeholder={t === "staff" ? "کدی که کارکنان می‌گویند" : "جوابت را بنویس"}
							inputMode={s.answer_type === "number" ? "numeric" : undefined}
						/>
					</label>
					<button type="submit" className="bd-action" disabled={busy || !text.trim() || !!result?.ok}>
						ثبت
					</button>
				</form>
			) : null}
			{t === "qr" && !result?.ok ? (
				<button type="button" className="bd-action" disabled={busy} onClick={() => void check()}>
					<Icon name="qr-code" /> فرض کن QR را اسکن کرد
				</button>
			) : null}
			{t === "location" && !result?.ok ? (
				<div className="bd-actions">
					<button
						type="button"
						className="bd-action"
						disabled={busy}
						onClick={() =>
							void currentPosition()
								.then((p) => check(p))
								.catch((e) => setResult({ ok: false, message: e instanceof LocationError ? e.message : "موقعیت پیدا نشد." }))
						}
					>
						<Icon name="map-pin" /> سنجش موقعیت من
					</button>
					<button type="button" className="bd-secondary" disabled={busy} onClick={() => void check({ simulate_location: true })}>
						فرض کن رسیده است
					</button>
				</div>
			) : null}
			{(t === "media" || t === "reward") && !result?.ok ? (
				<button type="button" className="bd-action" disabled={busy} onClick={() => void check()}>
					{s.continue || "ادامه"}
				</button>
			) : null}
			{s.hints.length && !result?.ok ? (
				<div className="gmb-play-hints">
					{s.hints.slice(0, hints).map((h, i) => (
						<p key={i} className="gmb-play-hint">
							<Icon name="lightbulb" /> {h}
						</p>
					))}
					{hints < s.hints.length ? (
						<button type="button" className="bd-text-btn" onClick={() => setHints(hints + 1)}>
							<Icon name="lightbulb" /> {hints ? "راهنمایی بعدی" : "راهنمایی می‌خواهم"}
						</button>
					) : null}
					{canSkip ? (
						<button type="button" className="bd-secondary" onClick={onPassed}>
							<Icon name="skip-forward" /> رد شدن از این سؤال
						</button>
					) : null}
				</div>
			) : null}
			<div aria-live="polite">
				{result ? (
					<Notice tone={result.ok ? "ok" : "warn"}>
						{result.message}
						{result.ok && result.coupon ? ` (کد: ${result.coupon})` : ""}
					</Notice>
				) : null}
			</div>
			{result?.ok ? (
				<button type="button" className="bd-action" autoFocus onClick={onPassed}>
					مرحلهٔ بعد <Icon name="arrow-left" />
				</button>
			) : null}
			<div className="gmb-creator-tools" role="group" aria-label="ابزار سازنده (فقط در امتحان)">
				<span className="gmb-creator-label">
					<Icon name="eye" /> فقط برای تو
				</span>
				{answer ? (
					<button type="button" className="bd-text-btn" aria-expanded={shown} onClick={() => setShown(!shown)}>
						{shown ? "پنهان کردن جواب" : "نشان دادن جواب"}
					</button>
				) : null}
				{shown && answer ? (
					<span className="gmb-answer" role="status">
						جواب: <b>{answer}</b>
						{s.answers.length > 1 ? ` (و ${fa(s.answers.length - 1)} شکل دیگر)` : ""}
					</span>
				) : null}
				{!result?.ok ? (
					<button type="button" className="bd-text-btn" onClick={onPassed}>
						<Icon name="skip-forward" /> رد شدن (امتحانی)
					</button>
				) : null}
				<button type="button" className="bd-text-btn" onClick={onEdit}>
					<Icon name="pencil" /> ویرایش این مرحله
				</button>
			</div>
		</div>
	);
}
