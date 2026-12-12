"use client";

import { useEffect, useRef, useState } from "react";

import Link from "next/link";

import Icon from "../../Icon";
import { LoadState, Notice } from "../../ui";
import CreatorShell, { GM } from "../CreatorShell";
import { type AiState, gameAction, useGame } from "../api";
import LocalPlay from "./LocalPlay";

import { gameErrorMessage } from "@/api/games/request";

/** Why the AI texts aren't there, in a sentence (the pre-written ones always are). */
const FAILED: Record<string, string> = {
	limit: "سهم امروزت از نوشتن با هوش مصنوعی تموم شده؛ متن‌های آمادهٔ ما رو گذاشتیم.",
	unavailable: "نوشتن با هوش مصنوعی الان در دسترس نیست؛ متن‌های آمادهٔ ما رو گذاشتیم.",
};
const failedText = (ai: AiState) => FAILED[ai.reason ?? ""] ?? "نوشتن با هوش مصنوعی این بار نشد؛ متن‌های آمادهٔ ما رو گذاشتیم.";

/**
 * «ببین دوستت چه می‌بیند» (2026-12-12, after joygram.io): right after «برای کیه؟», the game written
 * for that person, full screen and playable exactly as they will meet it (in this browser: nothing is
 * recorded or sent). Two ways on, always in reach and again at the end: change something (the editor)
 * or get it ready to send. With «متن‌ها رو هوش مصنوعی بنویسه» the texts are written in the background
 * first (ai_writer.py): a short wait, then the game; «یه نسخهٔ دیگه بنویس» asks once more.
 */
export default function FullPreview({ id }: { id: string }) {
	const [poll, setPoll] = useState<number | false>(false);
	const game = useGame(id, poll);
	const g = game.data?.result?.game;
	const d = g?.draft;
	const ai = g?.ai ?? null;
	const writing = ai?.state === "writing";
	// (asked to see the game without waiting: the texts may still change once the writing is done)
	const [skip, setSkip] = useState(false);
	const [asking, setAsking] = useState(false);
	const [problem, setProblem] = useState<string | null>(null);
	// (the outcome is said only for a writing seen here, not on every later visit)
	const [watched, setWatched] = useState(false);
	useEffect(() => {
		// (opened straight from «بساز و ببین»: the writing may already be over, a quick refusal for one)
		if (new URLSearchParams(window.location.search).has("new")) setWatched(true);
	}, []);
	useEffect(() => {
		setPoll(writing ? 2000 : false);
		if (writing) setWatched(true);
	}, [writing]);
	const top = useRef<HTMLHeadingElement>(null);
	useEffect(() => {
		if (d && !writing) top.current?.focus();
	}, [d, writing]);
	const edit = `${GM.game(id)}?step=personalize`;
	const send = `${GM.game(id)}?step=share`;
	const again = async () => {
		if (asking) return;
		setAsking(true);
		setProblem(null);
		try {
			await gameAction(id, "ai-write");
			setSkip(false);
			await game.refetch();
		} catch (e) {
			setProblem(gameErrorMessage(e));
		} finally {
			setAsking(false);
		}
	};
	const againButton = ai?.again ? (
		<button type="button" className="bd-text-btn gmq-ai-again" disabled={asking} aria-busy={asking} onClick={() => void again()}>
			<Icon name={asking ? "loader-circle" : "rotate-ccw"} className={asking ? "bd-spin" : undefined} />
			{ai.state === "failed" ? "دوباره امتحان کن" : "یه نسخهٔ دیگه بنویس"}
		</button>
	) : null;
	return (
		<CreatorShell nav="create" title="ببین دوستت چه می‌بیند" bare>
			<div className="gmq-full">
				<header className="gmq-full-bar">
					<Link className="gmq-full-x" href={edit} aria-label="بستن پیش‌نمایش و رفتن به ویرایش">
						<Icon name="x" />
					</Link>
					<h1 ref={top} tabIndex={-1}>
						ببین دوستت چه می‌بیند
						<small>نمایشی؛ چیزی ثبت یا فرستاده نمی‌شه</small>
					</h1>
					<Link className="bd-action gmq-full-send" href={send}>
						بفرست <Icon name="arrow-left" />
					</Link>
				</header>
				<div className="gmq-full-body">
					<LoadState loading={game.isLoading} error={game.error} onRetry={game.refetch} />
					{writing && !skip ? (
						<div className="gmq-writing" role="status" aria-live="polite">
							<span className="gmq-writing-icon" aria-hidden="true">
								<Icon name="sparkles" />
							</span>
							<h2>دارم متن‌ها رو برات می‌نویسم…</h2>
							<p className="bd-muted">از روی جواب‌هات، با هوش مصنوعی. معمولاً کمتر از نیم دقیقه طول می‌کشه؛ اگه نشد، متن‌های آمادهٔ ما سر جاشه.</p>
							<span className="gmq-writing-dots" aria-hidden="true">
								<span />
								<span />
								<span />
							</span>
							<button type="button" className="bd-text-btn" onClick={() => setSkip(true)}>
								منتظر نمی‌مونم؛ با متن‌های آماده نشونم بده
							</button>
						</div>
					) : null}
					{d && (!writing || skip) ? (
						<>
							{ai && ai.state === "done" ? (
								<p className="gmq-ai-bar" role="status">
									<Icon name="sparkles" />
									<span>{watched ? "متن‌ها رو هوش مصنوعی نوشت." : "متن‌های این بازی رو هوش مصنوعی نوشته."} اگه جایی به دلت ننشست، عوضش کن.</span>
									{againButton}
								</p>
							) : null}
							{ai && ai.state === "failed" && ai.reason !== "edited" && watched ? (
								<p className="gmq-ai-bar gmq-ai-bar-off" role="status">
									<Icon name="info" />
									<span>{failedText(ai)}</span>
									{againButton}
								</p>
							) : null}
							{writing ? (
								<p className="gmq-ai-bar gmq-ai-bar-off">
									<Icon name="loader-circle" className="bd-spin" />
									<span>هنوز داره می‌نویسه؛ وقتی تموم شد، متن‌ها همین‌جا عوض می‌شن.</span>
								</p>
							) : null}
							{problem ? <Notice>{problem}</Notice> : null}
							<LocalPlay
								key={g?.draft_saved_at ?? ""}
								definition={d}
								answerLabel="جوابی که گذاشتی"
								endText="همینه! می‌خوای چیزی رو عوض کنی یا بفرستیش؟"
								endAction={
									<div className="gmq-full-end">
										<Link className="bd-secondary" href={edit}>
											<Icon name="pencil" /> یه چیزی رو عوض کن
										</Link>
										<Link className="bd-action" href={send}>
											<Icon name="share-2" /> بفرست
										</Link>
									</div>
								}
							/>
						</>
					) : null}
				</div>
			</div>
		</CreatorShell>
	);
}
