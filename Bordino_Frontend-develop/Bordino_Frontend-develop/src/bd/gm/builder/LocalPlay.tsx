"use client";

import { useEffect, useRef, useState } from "react";

import Icon from "../../Icon";
import { fa } from "../../format";
import type { Definition } from "../api";
import { LocalEnvelopes } from "../envelopes/adapters";

/** The same answer however it is typed: Arabic ي/ك, Persian digits, extra spaces, the half-space. */
export const plain = (s: string) =>
	s
		.replace(/[يى]/g, "ی")
		.replace(/ك/g, "ک")
		.replace(/[۰-۹]/g, (c) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(c)))
		.replace(/‌/g, " ")
		.replace(/\s+/g, " ")
		.trim()
		.toLowerCase();

/** Envelopes («اولین دیدار») or questions: how a personal game is played. */
export const isEnvelopes = (d: Definition) => d.stages.every((s) => s.type === "reveal" || s.type === "media") && d.stages.some((s) => s.type === "reveal");

/**
 * A personal game played in this browser as its player would (2026-12-12): the template's sample in the
 * picker, «نمونه رو بازی کن», and «ببین دوستت چه می‌بیند» after «برای کیه؟». Nothing is created or
 * recorded. `answerLabel` names the answer shown under a typed question (nobody else could know it).
 */
export default function LocalPlay({
	definition,
	banner,
	endAction,
	endText,
	answerLabel = "جواب این نمونه",
	compact = false,
}: {
	definition: Definition;
	banner?: React.ReactNode;
	endAction?: React.ReactNode;
	endText?: string;
	answerLabel?: string;
	compact?: boolean;
}) {
	if (isEnvelopes(definition)) {
		return (
			<div className={compact ? "lp lp-compact" : "lp"}>
				{definition.cover ? <img className="lp-cover" src={`/media/${definition.cover}`} alt="" /> : null}
				<LocalEnvelopes definition={definition} remix={null} banner={banner} />
				{endAction ? <div className="lp-end-actions">{endAction}</div> : null}
			</div>
		);
	}
	return <LocalQuestions definition={definition} banner={banner} endAction={endAction} endText={endText} answerLabel={answerLabel} compact={compact} />;
}

function LocalQuestions({
	definition,
	banner,
	endAction,
	endText,
	answerLabel,
	compact,
}: {
	definition: Definition;
	banner?: React.ReactNode;
	endAction?: React.ReactNode;
	endText?: string;
	answerLabel: string;
	compact: boolean;
}) {
	const stages = definition.stages;
	const [at, setAt] = useState(-1); // -1: the story; stages.length: the ending
	const [typed, setTyped] = useState("");
	const [wrong, setWrong] = useState(false);
	const [hints, setHints] = useState(0);
	const heading = useRef<HTMLHeadingElement>(null);
	const s = stages[at];
	useEffect(() => {
		if (at >= 0) heading.current?.focus({ preventScroll: compact });
	}, [at, compact]);
	const next = () => {
		setTyped("");
		setWrong(false);
		setHints(0);
		setAt((i) => i + 1);
	};
	return (
		<div className={`env lp${compact ? " lp-compact" : ""}`} dir="rtl">
			{banner}
			{at < 0 ? (
				<section className="env-card env-intro">
					{definition.cover ? <img className="lp-cover" src={`/media/${definition.cover}`} alt="" /> : (
						<span className="env-seal" aria-hidden="true">
							<Icon name="heart" />
						</span>
					)}
					{definition.presenter ? <p className="env-kicker">از طرف {definition.presenter}</p> : null}
					<h2>{definition.title}</h2>
					{definition.summary ? <p className="bd-muted">{definition.summary}</p> : null}
					<p className="env-story">{definition.story}</p>
					<button type="button" className="bd-action env-go" onClick={next}>
						{definition.presentation?.start || "شروع"} <Icon name="arrow-left" />
					</button>
				</section>
			) : s ? (
				<section className="env-card" aria-live="polite">
					<p className="env-kicker">
						مرحلهٔ {fa(at + 1)} از {fa(stages.length)}
					</p>
					{s.title ? (
						<h3 ref={heading} tabIndex={-1}>
							{s.title}
						</h3>
					) : null}
					{s.image ? <img className="lp-img" src={`/media/${s.image}`} alt="" /> : null}
					{s.text ? <p className="env-note-text">{s.text}</p> : null}
					{s.type === "question" || s.type === "choice" || s.type === "puzzle" ? (
						<form
							className="env-question-form"
							onSubmit={(e) => {
								e.preventDefault();
								if (s.answers.some((a) => plain(a) === plain(typed))) next();
								else setWrong(true);
							}}
						>
							<p className="env-question">{s.question}</p>
							{s.type === "choice" ? (
								<div className="env-options" role="group" aria-label={s.question}>
									{s.options.map((o) => (
										<button key={o} type="button" aria-pressed={typed === o} className={`env-option${typed === o ? " env-option-picked" : ""}`} onClick={() => {
											setTyped(o);
											setWrong(false);
										}}>
											{o}
										</button>
									))}
								</div>
							) : (
								<input
									className="env-answer"
									value={typed}
									aria-label="جواب"
									autoComplete="off"
									onChange={(e) => {
										setTyped(e.target.value);
										setWrong(false);
									}}
								/>
							)}
							{s.type !== "choice" && s.answers[0] ? (
								<small className="bd-muted">
									{answerLabel}: «{s.answers[0]}»
								</small>
							) : null}
							{s.hints.length ? (
								hints ? (
									<p className="lp-hint">
										<Icon name="lightbulb" /> {s.hints.slice(0, hints).join("، ")}
									</p>
								) : (
									<button type="button" className="bd-text-btn" onClick={() => setHints(1)}>
										<Icon name="lightbulb" /> راهنمایی
									</button>
								)
							) : null}
							<button type="submit" className="bd-action env-go" disabled={!typed.trim()}>
								ثبت جواب <Icon name="arrow-left" />
							</button>
							{wrong ? <p className="env-problem">نه، این نیست؛ دوباره فکر کن.</p> : null}
						</form>
					) : (
						<>
							{s.type === "reward" && s.coupon ? <p className="lp-gift">{s.coupon}</p> : null}
							<button type="button" className="bd-action env-go" onClick={next}>
								{s.continue || "ادامه"} <Icon name="arrow-left" />
							</button>
						</>
					)}
				</section>
			) : (
				<section className="env-card env-note" aria-live="polite">
					<span className="env-seal" aria-hidden="true">
						<Icon name="party-popper" />
					</span>
					<p className="env-note-text">{definition.completion_message || "تمام!"}</p>
					<button type="button" className="bd-text-btn lp-again" onClick={() => setAt(-1)}>
						<Icon name="rotate-ccw" /> دوباره از اول
					</button>
				</section>
			)}
			{at >= stages.length && endAction ? (
				<div className="lp-end-actions">
					{endText ? <p className="bd-muted env-sample-end">{endText}</p> : null}
					{endAction}
				</div>
			) : null}
		</div>
	);
}
