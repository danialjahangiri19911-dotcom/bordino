"use client";

import { useState } from "react";

import Link from "next/link";
import { useRouter } from "next/navigation";

import Icon from "../../Icon";
import { LoadState, Notice } from "../../ui";
import CreatorShell, { GM } from "../CreatorShell";
import { type Definition, useTemplateSample } from "../api";
import { createPersonalOnce } from "../builder/TemplatePicker";
import { LocalEnvelopes } from "./adapters";

import { gameErrorMessage } from "@/api/games/request";

/** «نمونه رو بازی کن» (2026-12-05): the template's sample, played as the recipient would — in this
 * browser, nothing created or saved. «برای خودمون بساز» makes the creator's own copy. */
export function TemplateSample({ templateKey }: { templateKey: string }) {
	const sample = useTemplateSample(templateKey);
	const router = useRouter();
	const [busy, setBusy] = useState(false);
	const [problem, setProblem] = useState<string | null>(null);
	const d = sample.data?.result?.definition;
	const make = async () => {
		setBusy(true);
		setProblem(null);
		try {
			// (the same one-draft guard as the template cards: a second tap or a lost answer makes no second game)
			router.replace(GM.game(await createPersonalOnce(templateKey)));
		} catch (e) {
			setProblem(gameErrorMessage(e));
			setBusy(false);
		}
	};
	return (
		<CreatorShell nav="create" title={d?.title ?? "نمونهٔ بازی"}>
			<LoadState loading={sample.isLoading} error={sample.error} onRetry={sample.refetch} />
			{d
				? (() => {
						const banner = (
							<div className="env-banner">
								<Icon name="eye" />
								<span>این یه نمونه‌ست؛ چیزی ساخته یا ذخیره نمی‌شه.</span>
								<button type="button" className="bd-action" disabled={busy} onClick={() => void make()}>
									{busy ? <Icon name="loader-circle" className="bd-spin" /> : <Icon name="pencil" />} شخصی‌سازی این قالب
								</button>
							</div>
						);
						return d.stages.every((s) => s.type === "reveal" || s.type === "media") && d.stages.some((s) => s.type === "reveal") ? (
							<LocalEnvelopes definition={d} remix={null} banner={banner} />
						) : (
							<LocalQuestions definition={d} banner={banner} endAction={banner} />
						);
					})()
				: null}
			{problem ? <Notice>{problem}</Notice> : null}
			<Link className="my-back" href={`${GM.create}?template=${encodeURIComponent(templateKey)}`}>
				<Icon name="arrow-left" /> برگشت به قالب‌ها
			</Link>
		</CreatorShell>
	);
}

/** The same answer however it is typed: Arabic ي/ك, Persian digits, extra spaces, the half-space. */
const plain = (s: string) =>
	s
		.replace(/[يى]/g, "ی")
		.replace(/ك/g, "ک")
		.replace(/[۰-۹]/g, (c) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(c)))
		.replace(/\u200c/g, " ")
		.replace(/\s+/g, " ")
		.trim()
		.toLowerCase();

/** A sample of a question game («شاید ندونی چقدر دوستت دارم», 2026-12-06): its story, each question in
 * turn (checked here; the sample's answer is shown, since nobody else could know it), then its ending. */
function LocalQuestions({ definition, banner, endAction }: { definition: Definition; banner: React.ReactNode; endAction?: React.ReactNode }) {
	const stages = definition.stages;
	const [at, setAt] = useState(-1); // -1: the story; stages.length: the ending
	const [typed, setTyped] = useState("");
	const [wrong, setWrong] = useState(false);
	const s = stages[at];
	const next = () => {
		setTyped("");
		setWrong(false);
		setAt((i) => i + 1);
	};
	return (
		<div className="env" dir="rtl">
			{banner}
			{at < 0 ? (
				<section className="env-card env-intro">
					<span className="env-seal" aria-hidden="true">
						<Icon name="heart" />
					</span>
					<h2>{definition.title}</h2>
					{definition.summary ? <p className="bd-muted">{definition.summary}</p> : null}
					<p className="env-story">{definition.story}</p>
					<button type="button" className="bd-action env-go" onClick={next}>
						{definition.presentation?.start || "شروع"} <Icon name="arrow-left" />
					</button>
				</section>
			) : s ? (
				<section className="env-card" aria-live="polite">
					<h3>{s.title}</h3>
					{s.text ? <p className="env-note-text">{s.text}</p> : null}
					{s.type === "question" || s.type === "choice" ? (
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
										<button key={o} type="button" className={`env-option${typed === o ? " env-option-picked" : ""}`} onClick={() => setTyped(o)}>
											{o}
										</button>
									))}
								</div>
							) : (
								<input className="env-answer" value={typed} aria-label="جواب" autoComplete="off" onChange={(e) => {
									setTyped(e.target.value);
									setWrong(false);
								}} />
							)}
							<small className="bd-muted">جواب این نمونه: «{s.answers.join("» یا «")}»</small>
							<button type="submit" className="bd-action env-go" disabled={!typed.trim()}>
								ثبت جواب <Icon name="arrow-left" />
							</button>
							{wrong ? <p className="env-problem">نه، این نیست؛ دوباره فکر کن.</p> : null}
						</form>
					) : (
						<button type="button" className="bd-action env-go" onClick={next}>
							ادامه <Icon name="arrow-left" />
						</button>
					)}
				</section>
			) : (
				<section className="env-card env-note" aria-live="polite">
					<span className="env-seal" aria-hidden="true">
						<Icon name="heart" />
					</span>
					<p className="env-note-text">{definition.completion_message || "تمام!"}</p>
				</section>
			)}
			{at >= stages.length && endAction ? (
				<>
					<p className="bd-muted env-sample-end">نمونه تمام شد. می‌خواهی همین را برای دوستت شخصی کنی؟</p>
					{endAction}
				</>
			) : null}
		</div>
	);
}
