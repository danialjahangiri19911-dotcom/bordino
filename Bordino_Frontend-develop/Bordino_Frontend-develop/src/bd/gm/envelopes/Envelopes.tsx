"use client";

import { useEffect, useRef, useState } from "react";

import Link from "next/link";

import Icon from "../../Icon";
import { fa } from "../../format";
import "./envelopes.css";

/**
 * «اولین دیدار، از اون طرف میز» (2026-12-05): a game shown as envelopes, one at a time. The player
 * picks first; then the sender's envelope opens (nothing is right or wrong: no ticks, no crosses, no
 * coins, no retries). The last stage is a note («یه چیز دیگه مونده…»), then «منم یکی بسازم».
 *
 * The same screen plays a real game (the server records each pick: EnvelopeMystery) and a sample or
 * the editor's «از نگاه بازیکن ببین» (nothing is recorded: LocalEnvelopes). Both hand it the steps as
 * they are now and two actions; it only keeps which envelope is in view.
 */
export interface EnvStep {
	id: string;
	kind: "reveal" | "note";
	title: string;
	/** reveal: the question and its options; note: the note itself. */
	question: string;
	options: string[];
	text: string;
	continueLabel: string;
	/** Once picked: what the sender's envelope says. */
	opened: { choice: string; echo: boolean; head: string; text: string } | null;
	/** A note read to the end. */
	done: boolean;
	/** «جواب‌هایی که ثبت می‌کنی…» before this pick (the first answer its creator will see). */
	sharedNote?: string | null;
}

interface Props {
	title: string;
	story: string;
	startLabel: string;
	started: boolean;
	finished: boolean;
	steps: EnvStep[];
	onStart: () => Promise<void> | void;
	onPick: (step: EnvStep, option: string) => Promise<void> | void;
	onFinish: (step: EnvStep) => Promise<void> | void;
	/** «منم یکی بسازم»: a fresh copy of the public sample (never this game's own notes). */
	remixHref?: string | null;
	busy?: boolean;
	problem?: string | null;
	/** A sample or a preview: said quietly at the top. */
	banner?: React.ReactNode;
}

const ORDINAL = ["اول", "دوم", "سوم", "چهارم", "پنجم", "ششم"];

export default function Envelopes({ title, story, startLabel, started, finished, steps, onStart, onPick, onFinish, remixHref, busy = false, problem, banner }: Props) {
	const firstOpen = () => {
		const i = steps.findIndex((s) => (s.kind === "reveal" ? !s.opened : !s.done));
		return i < 0 ? steps.length - 1 : i;
	};
	// The envelope in view: the first unopened one; an opened one stays until «ادامه».
	const [view, setView] = useState<number>(() => (finished ? steps.length - 1 : firstOpen()));
	const [picked, setPicked] = useState<string | null>(null);
	const top = useRef<HTMLDivElement>(null);
	useEffect(() => {
		top.current?.scrollIntoView({ block: "start", behavior: "smooth" });
	}, [view, started]);
	const step = steps[Math.max(0, Math.min(view, steps.length - 1))];
	const envelopes = steps.filter((s) => s.kind === "reveal");

	if (!started) {
		return (
			<div className="env" ref={top} dir="rtl">
				{banner}
				<section className="env-card env-intro">
					<span className="env-seal" aria-hidden="true">
						<Icon name="heart" />
					</span>
					<h2>{title}</h2>
					<p className="env-story">{story}</p>
					<div className="env-stack" aria-hidden="true">
						{envelopes.map((s) => (
							<span key={s.id} className="env-mini" />
						))}
					</div>
					<button type="button" className="bd-action env-go" disabled={busy} onClick={() => void onStart()}>
						{startLabel || "شروع"} <Icon name="arrow-left" />
					</button>
					{problem ? <p className="env-problem">{problem}</p> : null}
				</section>
			</div>
		);
	}

	const index = steps.indexOf(step);
	const envNumber = envelopes.indexOf(step) + 1;
	const next = () => {
		setPicked(null);
		setView(index + 1);
	};

	return (
		<div className="env" ref={top} dir="rtl">
			{banner}
			<nav className="env-strip" aria-label="پاکت‌ها">
				{steps.map((s, i) => {
					const open = s.kind === "reveal" ? !!s.opened : s.done;
					const reachable = i <= index || open;
					return (
						<button
							key={s.id}
							type="button"
							className={`env-dot${i === index ? " env-dot-now" : ""}${open ? " env-dot-open" : ""}`}
							aria-current={i === index ? "step" : undefined}
							aria-label={s.kind === "reveal" ? `پاکت ${ORDINAL[envelopes.indexOf(s)] ?? fa(i + 1)}${open ? "، باز شده" : ""}` : s.title}
							disabled={!reachable}
							onClick={() => {
								setPicked(null);
								setView(i);
							}}
						>
							{s.kind === "reveal" ? <span className="env-dot-flap" aria-hidden="true" /> : <Icon name="heart" />}
						</button>
					);
				})}
			</nav>

			{step.kind === "reveal" ? (
				<section className={`env-card${step.opened ? " env-opened" : ""}`} aria-live="polite">
					<p className="env-kicker">پاکت {ORDINAL[envNumber - 1] ?? fa(envNumber)}</p>
					<h3>{step.title}</h3>
					{!step.opened ? (
						<>
							<p className="env-question">{step.question}</p>
							{step.sharedNote ? <p className="env-shared">{step.sharedNote}</p> : null}
							<div className="env-options" role="group" aria-label={step.question}>
								{step.options.map((o) => (
									<button
										key={o}
										type="button"
										className={`env-option${picked === o ? " env-option-picked" : ""}`}
										disabled={busy}
										onClick={() => {
											setPicked(o);
											void onPick(step, o);
										}}
									>
										{o}
									</button>
								))}
							</div>
						</>
					) : (
						<>
							{step.opened.echo ? (
								<p className="env-mine">
									<small>انتخاب تو</small>
									<span>{step.opened.choice}</span>
								</p>
							) : null}
							<div className="env-letter">
								<span className="env-letter-flap" aria-hidden="true" />
								<small>توی پاکت من</small>
								{step.opened.head ? <b>{step.opened.head}</b> : null}
								<p>{step.opened.text}</p>
							</div>
							<button type="button" className="bd-action env-go" onClick={next}>
								{step.continueLabel || "ادامه"} <Icon name="arrow-left" />
							</button>
						</>
					)}
					{problem ? <p className="env-problem">{problem}</p> : null}
				</section>
			) : (
				<section className="env-card env-note" aria-live="polite">
					<span className="env-seal" aria-hidden="true">
						<Icon name="heart" />
					</span>
					<h3>{step.title}</h3>
					<p className="env-note-text">{step.text}</p>
					{!step.done ? (
						<button type="button" className="bd-action env-go" disabled={busy} onClick={() => void onFinish(step)}>
							{step.continueLabel || "تمام"}
						</button>
					) : (
						<p className="env-done">
							<Icon name="party-popper" /> تولدت مبارک!
						</p>
					)}
					{remixHref ? (
						<Link className="env-remix" href={remixHref}>
							منم یکی بسازم
						</Link>
					) : null}
					{problem ? <p className="env-problem">{problem}</p> : null}
				</section>
			)}
		</div>
	);
}
