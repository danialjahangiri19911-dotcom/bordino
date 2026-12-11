"use client";

import { type FormEvent, useEffect, useRef, useState } from "react";

import Link from "next/link";
import { useRouter } from "next/navigation";

import { updateUrl } from "../BackButton";
import Icon from "../Icon";
import { fa } from "../format";
import QrScanner, { canScanQr } from "../missions/QrScanner";
import { claimQr } from "../missions/api";
import {
	LocationError,
	type MysteryDetail,
	type MysteryHint,
	type MysteryPlace,
	type MysteryQrReward,
	type MysteryStep,
	type Proof,
	appTooOld,
	checkinMystery,
	codeFromScan,
	currentPosition,
	revealHint,
	skipStep,
	SHARED_ANSWERS_NOTE,
	sharesNextAnswer,
	startMystery,
	useMystery,
} from "../missions/mystery";
import { EnvelopeMystery } from "../gm/envelopes/adapters";
import { AppShell, EmptyState, LoadState, R } from "../ui";
import { useQueryClient } from "@tanstack/react-query";

import { gameErrorMessage } from "@/api/games/request";

const STATE_TEXT: Record<string, string> = {
	upcoming: "این معما هنوز شروع نشده است.",
	expired: "زمان این معما تمام شده است.",
	full: "ظرفیت این معما تکمیل شده است.",
	inactive: "این معما فعلاً غیرفعال است.",
	empty: "این معما هنوز آماده نیست.",
};

type Current = Extract<MysteryStep, { state: "current" }>;
/** A solved step's celebration: `found` = a real place reached (else an answer that was right). */
type Win = {
	place: string;
	found: boolean;
	points: number;
	bonus: number;
	finished: boolean;
};

function dateText(iso: string) {
	return new Intl.DateTimeFormat("fa-IR", {
		month: "long",
		day: "numeric",
	}).format(new Date(iso));
}

/** A solved step's place: what the mystery is there to introduce. */
function PlaceCard({ place }: { place: MysteryPlace }) {
	const real = place.is_place !== false;
	return (
		<div className="my-place">
			{real ? (
				<div className="my-place-head">
					{place.logo ? (
						<img src={place.logo} alt="" width={48} height={48} />
					) : (
						<Icon name="map-pin" />
					)}
					<div>
						<b>{place.name}</b>
						{place.address ? <small>{place.address}</small> : null}
					</div>
				</div>
			) : null}
			{real && place.about ? (
				<p className="my-place-about">{place.about}</p>
			) : null}
			{place.coupon ? (
				<p className="my-offer my-coupon">
					<Icon name="ticket" /> کد هدیه: <bdi dir="ltr">{place.coupon}</bdi>
				</p>
			) : null}
			{place.offer ? (
				<p className="my-offer">
					<Icon name="gift" /> {place.offer}
				</p>
			) : null}
			{place.map || place.url ? (
				<div className="my-place-links">
					{place.map ? (
						<a
							className="bd-secondary"
							href={place.map}
							target="_blank"
							rel="noopener noreferrer"
						>
							<Icon name="map-pin" /> مسیریابی
						</a>
					) : null}
					{place.url ? (
						<a
							className="bd-secondary"
							href={place.url}
							target="_blank"
							rel="noopener noreferrer"
						>
							<Icon name="external-link" /> سایت یا صفحه
						</a>
					) : null}
				</div>
			) : null}
		</div>
	);
}

const PROOF_HELP: Record<Current["proof"], string> = {
	qr: "به محل که رسیدی، QR آنجا را اسکن کن.",
	gps: "به محل که رسیدی، «من اینجام» را بزن تا موقعیت گوشی سنجیده شود.",
	answer: "جواب این پرسش فقط در خود محل پیدا می‌شود.",
	staff: "به محل که رسیدی، از کارکنان آنجا «کد بردینو» را بگیر.",
	choice: "گزینهٔ درست را انتخاب کن.",
	info: "بخوان و «ادامه» را بزن.",
	reveal: "یکی را انتخاب کن؛ درست و غلط ندارد.",
};

/** «۲:۰۵» */
function clock(seconds: number) {
	const m = Math.floor(seconds / 60);
	return `${fa(m)}:${fa(seconds % 60).padStart(2, "۰")}`;
}

/** A stage's time limit, ticking down (the server decides; this only shows it). */
function StageTimer({ step }: { step: Current }) {
	const [until] = useState(() =>
		step.time_left_s != null ? Date.now() + step.time_left_s * 1000 : 0,
	);
	const [now, setNow] = useState(() => Date.now());
	useEffect(() => {
		if (!until) return;
		const t = window.setInterval(() => setNow(Date.now()), 1000);
		return () => window.clearInterval(t);
	}, [until]);
	if (!until) return null;
	const left = Math.max(0, Math.ceil((until - now) / 1000));
	return (
		<p
			className={`my-timer ${left ? "" : "my-timer-over"}`}
			role="timer"
			aria-live="off"
		>
			<Icon name="timer" />{" "}
			{left
				? `مهلت: ${clock(left)}`
				: "مهلت تمام شد؛ هنوز می‌توانی حل کنی ولی سکهٔ این مرحله صفر است."}
		</p>
	);
}

const NEXT_HINT: Record<MysteryHint["kind"], string> = {
	text: "راهنمایی",
	place: "نشان دادن محل",
	answer: "نشان دادن جواب",
};

/** The step's help, a level at a time: each costs some of its points, so it asks once first. */
function Hints({
	step,
	busy,
	onHint,
}: {
	step: Current;
	busy: boolean;
	onHint: () => void;
}) {
	const [asking, setAsking] = useState(false);
	const shown = step.hints ?? []; // (a server before the help levels sends none)
	useEffect(() => setAsking(false), [step.id, shown.length]);
	const next = step.next_hint ?? null;
	return (
		<div className="my-hints">
			{shown.map((h, i) => (
				<div key={i} className={`my-hint my-hint-${h.kind}`}>
					<b>
						{h.kind === "text"
							? `راهنمایی ${fa(i + 1)}`
							: h.kind === "place"
								? "محل"
								: "جواب"}
					</b>
					{h.kind === "text" ? <p>{h.text}</p> : null}
					{h.kind === "place" ? (
						<p>
							{h.name}
							{h.address ? ` — ${h.address}` : ""}
							{h.map ? (
								<>
									{" "}
									<a href={h.map} target="_blank" rel="noopener noreferrer">
										<Icon name="map-pin" /> مسیریابی
									</a>
								</>
							) : null}
						</p>
					) : null}
					{h.kind === "answer" ? (
						<p>
							<bdi className="my-hint-answer">{h.answer}</bdi> — همین را بنویس؛
							این مرحله سکه‌ای ندارد.
						</p>
					) : null}
				</div>
			))}
			{next ? (
				asking ? (
					<div className="my-hint-ask" role="group" aria-label="تأیید راهنمایی">
						<span>
							{next === "answer"
								? "با دیدن جواب، سکهٔ این مرحله صفر می‌شود."
								: `${fa(step.next_hint_cost)} سکه از این مرحله کم می‌شود.`}
						</span>
						<button
							type="button"
							className="bd-action"
							disabled={busy}
							onClick={onHint}
						>
							{NEXT_HINT[next]}
						</button>
						<button
							type="button"
							className="bd-secondary"
							disabled={busy}
							onClick={() => setAsking(false)}
						>
							نه
						</button>
					</div>
				) : (
					<button
						type="button"
						className="my-hint-button"
						disabled={busy}
						onClick={() => setAsking(true)}
					>
						<Icon name="lightbulb" />{" "}
						{shown.length && next === "text"
							? "راهنمایی بیشتر"
							: NEXT_HINT[next]}
						<small>
							({fa(shown.length + 1)} از {fa(step.hints_total)}
							{step.next_hint_cost && next !== "answer"
								? ` · −${fa(step.next_hint_cost)} سکه`
								: ""}
							)
						</small>
					</button>
				)
			) : null}
		</div>
	);
}

/** The step to solve now: its clue, its help, and the way to prove the player is there. */
function CurrentStep({
	step,
	lockedIn,
	busy,
	onProve,
	onScan,
	onHint,
	onSkip,
}: {
	step: Current;
	lockedIn: number;
	busy: boolean;
	onProve: (proof: Proof) => void;
	onScan: () => void;
	onHint: () => void;
	onSkip: () => void;
}) {
	const [skipAsk, setSkipAsk] = useState(false);
	useEffect(() => setSkipAsk(false), [step.id]);
	const [text, setText] = useState("");
	const [scanHere, setScanHere] = useState(false);
	const oldApp = appTooOld();
	useEffect(() => {
		if (!appTooOld()) void canScanQr().then(setScanHere);
	}, []);
	useEffect(() => setText(""), [step.id]);
	const typed = step.proof === "answer" || step.proof === "staff";
	const [picked, setPicked] = useState<string | null>(null);
	useEffect(() => setPicked(null), [step.id]);
	const submit = (e: FormEvent) => {
		e.preventDefault();
		if (!text.trim()) return;
		onProve(step.proof === "staff" ? { code: text } : { answer: text });
	};
	return (
		<div className="my-current">
			<p className="my-clue">{step.clue}</p>
			{step.clue_image ? (
				<img className="my-clue-image" src={step.clue_image} alt="تصویر سرنخ" />
			) : null}
			<Hints step={step} busy={busy} onHint={onHint} />
			{step.can_skip ? (
				skipAsk ? (
					<div className="my-hint-ask" role="group" aria-label="رد شدن از این مرحله">
						<span>بدون جواب می‌روی سراغ مرحلهٔ بعد. مطمئنی؟</span>
						<button type="button" className="bd-action" disabled={busy} onClick={onSkip}>
							رد شو
						</button>
						<button type="button" className="bd-secondary" disabled={busy} onClick={() => setSkipAsk(false)}>
							نه، ادامه می‌دهم
						</button>
					</div>
				) : (
					<button type="button" className="bd-secondary my-skip" disabled={busy} onClick={() => setSkipAsk(true)}>
						<Icon name="skip-forward" /> رد شدن از این سؤال
					</button>
				)
			) : step.skip_after_hint && step.next_hint ? (
				<p className="my-proof-help my-skip-note">
					<Icon name="info" /> اگر گیر کردی، بعد از دیدن یک راهنمایی می‌توانی از این سؤال رد شوی.
				</p>
			) : null}
			<p className="my-proof-help">
				<Icon name="info" />{" "}
				{step.proof === "answer" && !step.check_location
					? "جواب را بنویس."
					: step.proof === "choice" && step.any_option
						? "یکی را انتخاب کن."
						: step.proof === "info" && step.continue_label
							? `بخوان و «${step.continue_label}» را بزن.`
							: PROOF_HELP[step.proof]}
				{step.check_location && step.proof !== "gps"
					? " موقعیت گوشی هم سنجیده می‌شود."
					: ""}
			</p>
			{lockedIn > 0 ? (
				<p className="my-locked" role="status">
					<Icon name="hourglass" /> چند بار اشتباه شد؛{" "}
					{fa(Math.ceil(lockedIn / 60))} دقیقهٔ دیگر دوباره امتحان کن.
				</p>
			) : null}
			{step.proof === "qr" ? (
				scanHere ? (
					<button
						type="button"
						className="bd-action my-go"
						disabled={busy}
						onClick={onScan}
					>
						<Icon name="qr-code" /> اسکن QR محل
					</button>
				) : (
					<p className="my-note">
						QR محل را با دوربین گوشی اسکن کن؛ همین معما باز می‌شود و مرحله ثبت
						می‌شود.
					</p>
				)
			) : null}
			{oldApp && step.check_location ? (
				<p className="my-note">
					برای سنجیدن موقعیت، اپ بردینو را به‌روز کن (نسخهٔ ۱٫۴).{" "}
					<a href={updateUrl()}>دانلود نسخهٔ تازه</a>
				</p>
			) : null}
			<StageTimer key={step.id} step={step} />
			{(step.proof === "choice" || step.proof === "reveal") && !(oldApp && step.check_location) ? (
				<div className="my-choices">
					{step.question ? (
						<p className="my-question">{step.question}</p>
					) : null}
					<div
						className="my-choice-list"
						role="radiogroup"
						aria-label={step.question || "گزینه‌ها"}
					>
						{(step.options ?? []).map((o) => (
							<button
								key={o}
								type="button"
								role="radio"
								aria-checked={picked === o}
								className="my-choice"
								disabled={busy || lockedIn > 0}
								onClick={() => setPicked(o)}
							>
								{o}
							</button>
						))}
					</div>
					<button
						type="button"
						className="bd-action my-go"
						disabled={busy || lockedIn > 0 || !picked}
						onClick={() => picked && onProve({ answer: picked })}
					>
						{busy ? <Icon name="loader-circle" className="bd-spin" /> : null}{" "}
						ثبت جواب
					</button>
				</div>
			) : null}
			{step.proof === "info" && !(oldApp && step.check_location) ? (
				<button
					type="button"
					className="bd-action my-go"
					disabled={busy}
					onClick={() => onProve({})}
				>
					{busy ? <Icon name="loader-circle" className="bd-spin" /> : null}{" "}
					{/* (a stage's own button words, e.g. «بازش کن، فضول 😄»; else «ادامه») */}
					{step.continue_label || "ادامه"} <Icon name="arrow-right" />
				</button>
			) : null}
			{step.proof === "gps" && !oldApp ? (
				<button
					type="button"
					className="bd-action my-go"
					disabled={busy}
					onClick={() => onProve({})}
				>
					<Icon
						name={busy ? "loader-circle" : "map-pin"}
						className={busy ? "bd-spin" : undefined}
					/>{" "}
					من اینجام
				</button>
			) : null}
			{typed && !(oldApp && step.check_location) ? (
				<form className="my-answer" onSubmit={submit}>
					{step.proof === "answer" ? (
						<label htmlFor={`my-${step.id}`}>{step.question}</label>
					) : (
						<label htmlFor={`my-${step.id}`}>کد کارکنان محل</label>
					)}
					<div>
						<input
							id={`my-${step.id}`}
							value={text}
							onChange={(e) => setText(e.target.value)}
							maxLength={100}
							autoComplete="off"
							{...(step.answer_type === "number" && step.proof === "answer"
								? { inputMode: "numeric" as const, dir: "ltr" }
								: {})}
							enterKeyHint="send"
							disabled={busy || lockedIn > 0}
							placeholder={step.proof === "staff" ? "کدی که گرفتی" : "جوابت"}
						/>
						<button
							type="submit"
							className="bd-action"
							disabled={busy || lockedIn > 0 || !text.trim()}
						>
							{busy ? <Icon name="loader-circle" className="bd-spin" /> : "ثبت"}
						</button>
					</div>
				</form>
			) : null}
		</div>
	);
}

/** «معمای شهری»: the mystery's story, the clue to solve now, and the places found so far. */
export default function Mystery({ id }: { id: string }) {
	const { data, isLoading, error, refetch } = useMystery(id);
	const queryClient = useQueryClient();
	const router = useRouter();
	const [live, setLive] = useState<MysteryDetail | null>(null);
	const [busy, setBusy] = useState(false);
	const [problem, setProblem] = useState<string | null>(null);
	const [win, setWin] = useState<Win | null>(null);
	const [scanning, setScanning] = useState(false);
	const [lockedUntil, setLockedUntil] = useState(0);
	const [now, setNow] = useState(() => Date.now());
	useEffect(() => setLive(null), [data]);
	const m = live ?? data?.result?.mystery ?? null;
	// A newer version of a game this player already plays: their own (earlier) version opens.
	useEffect(() => {
		if (m && m.id !== id) router.replace(R.mystery(m.id));
	}, [m, id, router]);
	const lockedIn = Math.max(0, Math.ceil((lockedUntil - now) / 1000));

	useEffect(() => {
		if (m?.run?.locked_in) setLockedUntil(Date.now() + m.run.locked_in * 1000);
	}, [m?.run?.locked_in]);
	useEffect(() => {
		if (!lockedIn) return;
		const t = window.setTimeout(() => setNow(Date.now()), 1000);
		return () => window.clearTimeout(t);
	}, [lockedIn, now]);

	const current =
		m?.step_list.find((s): s is Current => s.state === "current") ?? null;
	// Finishing a creator's game here: its ending (the creator's message) is brought into view.
	const done = m?.run?.status === "completed";
	const wasDone = useRef<boolean | null>(null);
	useEffect(() => {
		if (wasDone.current === false && done) window.setTimeout(() => document.getElementById("my-ending-h")?.closest("section")?.scrollIntoView({ block: "start", behavior: "smooth" }), 60);
		if (m) wasDone.current = !!done;
	}, [done, m]);

	const refreshAll = () => void queryClient.invalidateQueries();

	const start = async () => {
		setBusy(true);
		setProblem(null);
		setWin(null);
		try {
			setLive((await startMystery(id)).mystery);
			refreshAll();
		} catch (e) {
			setProblem(gameErrorMessage(e));
		} finally {
			setBusy(false);
		}
	};

	const prove = async (proof: Proof) => {
		if (!current) return;
		setBusy(true);
		setProblem(null);
		setWin(null);
		try {
			const sent = { ...proof };
			if (current.check_location) Object.assign(sent, await currentPosition());
			const reward = await checkinMystery(id, current.id, sent);
			setLive(reward.mystery);
			if (!reward.already_rewarded)
				setWin({
					...placeOf(reward.mystery, current.id),
					points: reward.points,
					bonus: reward.bonus,
					finished: reward.finished,
				});
			refreshAll();
		} catch (e) {
			setProblem(e instanceof LocationError ? e.message : gameErrorMessage(e));
			void refetch(); // a wrong answer's count and wait
		} finally {
			setBusy(false);
		}
	};

	const hint = async () => {
		if (!current) return;
		setBusy(true);
		setProblem(null);
		try {
			setLive((await revealHint(id, current.id)).mystery);
		} catch (e) {
			setProblem(gameErrorMessage(e));
		} finally {
			setBusy(false);
		}
	};

	const skip = async () => {
		if (!current) return;
		setBusy(true);
		setProblem(null);
		setWin(null);
		try {
			setLive((await skipStep(id, current.id)).mystery);
			refreshAll();
		} catch (e) {
			setProblem(gameErrorMessage(e));
		} finally {
			setBusy(false);
		}
	};

	const scanned = async (text: string) => {
		setScanning(false);
		const code = codeFromScan(text);
		if (!code) {
			setProblem("این QR مال بردینو نیست.");
			return;
		}
		setBusy(true);
		setProblem(null);
		setWin(null);
		try {
			const reward = (await claimQr(code)) as MysteryQrReward;
			if (reward.mystery && reward.mystery.id === id) {
				if (!reward.already_rewarded)
					setWin({
						place: reward.title ?? "",
						found: true,
						points: reward.points - reward.mystery.bonus,
						bonus: reward.mystery.bonus,
						finished: reward.mystery.finished,
					});
			} else if (reward.mystery) {
				setProblem(
					`این QR مال معمای دیگری است («${reward.summary ?? ""}»)؛ سکه‌اش ثبت شد.`,
				);
			} else {
				setProblem(
					`این QR مال مأموریت «${reward.title ?? ""}» بود${reward.already_rewarded ? "" : ` و ${fa(reward.points)} سکه گرفتی`}.`,
				);
			}
			refreshAll();
		} catch (e) {
			setProblem(gameErrorMessage(e));
		} finally {
			setBusy(false);
		}
	};

	useEffect(() => {
		if (!win || win.finished) return;
		const t = window.setTimeout(() => setWin(null), 6000);
		return () => window.clearTimeout(t);
	}, [win]);

	if (!m) {
		return (
			<AppShell nav="earn" title="معمای شهری">
				<LoadState loading={isLoading} error={error} onRetry={refetch} />
			</AppShell>
		);
	}

	// A game shown as envelopes (Game Master «اولین دیدار», 2026-12-05): one envelope at a time, its
	// picks recorded by the server; the usual clue list is not used.
	if (m.presentation?.kind === "envelopes") {
		return (
			<AppShell nav="earn" title={m.title}>
				<EnvelopeMystery mystery={m} onChange={setLive} />
			</AppShell>
		);
	}

	const solved = m.step_list.filter((s) => s.state === "done").length;
	const finished = m.run?.status === "completed";
	const blocked = STATE_TEXT[m.state];

	return (
		<AppShell nav="earn" title={m.title}>
			<Link className="my-back" href={R.earn}>
				<Icon name="arrow-left" /> دریافت سکه
			</Link>
			<section className="bd-panel my-hero">
				{m.cover ? <img className="my-cover" src={m.cover} alt="" /> : null}
				<span className="bd-tag my-kicker">
					<Icon name="search" /> {m.creator ? "بازی سازندگان" : "معمای شهری"}
				</span>
				{m.creator && m.presenter ? (
					<span className="my-presenter">ارائه از {m.presenter}</span>
				) : null}
				<h2>{m.title}</h2>
				{m.summary ? <p className="my-summary">{m.summary}</p> : null}
				<ul className="my-facts">
					{m.area ? (
						<li>
							<Icon name="map-pin" /> {m.area}
						</li>
					) : null}
					<li>
						<Icon name="flag" /> {fa(m.steps)} مرحله
					</li>
					{m.duration_minutes ? (
						<li>
							<Icon name="clock" /> حدود {fa(m.duration_minutes)} دقیقه
						</li>
					) : null}
					{m.points ? (
						<li>
							<Icon name="coins" /> تا {fa(m.points)} سکه
						</li>
					) : null}
					{m.ends_at ? (
						<li>
							<Icon name="calendar-clock" /> تا {dateText(m.ends_at)}
						</li>
					) : null}
				</ul>
				{m.story ? <p className="my-story">{m.story}</p> : null}
				{m.in_grace &&
				m.grace_ends_at &&
				m.run &&
				m.run.status !== "completed" ? (
					<p className="my-note">
						<Icon name="hourglass" /> زمان این بازی تمام شده؛ چون شروعش کرده‌ای
						تا {dateText(m.grace_ends_at)} وقت داری تمامش کنی.
					</p>
				) : null}
				{m.leaderboard?.enabled ? (
					<div className="my-board">
						<b>
							<Icon name="trophy" /> جدول رده‌بندی: {m.leaderboard.name}
						</b>
						<small>{m.leaderboard.rules}</small>
						{m.leaderboard.visible ? (
							<Link className="bd-secondary" href={R.mysteryBoard(m.id)}>
								<Icon name="medal" /> دیدن جدول
							</Link>
						) : (
							<small className="bd-muted">
								{m.leaderboard.reason === "finish_first"
									? "جدول بعد از تمام کردن بازی باز می‌شود."
									: m.leaderboard.reason === "not_playing"
										? "بعد از شروع بازی، جدول را می‌بینی."
										: ""}
							</small>
						)}
					</div>
				) : null}
				{m.run ? (
					<div
						className="my-progress"
						aria-label={`${fa(solved)} از ${fa(m.steps)} مرحله`}
					>
						<span
							style={{ width: `${m.steps ? (solved / m.steps) * 100 : 0}%` }}
						/>
					</div>
				) : null}
				{m.run && !finished ? (
					<small className="my-progress-text">
						{fa(solved)} از {fa(m.steps)} مرحله
					</small>
				) : null}
				{!m.run ? (
					blocked ? (
						<p className="my-note">{blocked}</p>
					) : (
						<button
							type="button"
							className="bd-action my-go"
							disabled={busy}
							onClick={() => void start()}
						>
							<Icon name="rocket" /> شروع معما
						</button>
					)
				) : null}
			</section>

			{finished && m.creator ? (
				<section className="bd-panel my-ending" aria-labelledby="my-ending-h">
					<Icon name="party-popper" />
					<h2 id="my-ending-h" className={m.completion_message ? "gmb-sr" : undefined}>
						تمام شد!
					</h2>
					{m.completion_message ? <p className="my-ending-text">{m.completion_message}</p> : null}
					{m.run?.points_earned ? <small className="bd-muted">{fa(m.run.points_earned)} سکه از این بازی گرفتی.</small> : null}
					{m.private ? (
						<Link
							className="bd-text-btn my-ending-make"
							href={`/pwa/gm/new?category=personal${m.presentation?.remix ? `&template=${encodeURIComponent(m.presentation.remix)}` : ""}`}
						>
							<Icon name="sparkles" /> تو هم برای دوستت بساز
						</Link>
					) : null}
				</section>
			) : null}
			{win && !(win.finished && m.creator) ? (
				<div
					className={`bd-panel my-win ${win.finished ? "my-win-final" : ""}`}
					role="status"
				>
					<Icon name={win.finished ? "trophy" : "party-popper"} />
					<div>
						<b>
							{win.finished
								? "معما را حل کردی!"
								: win.found
									? `پیدایش کردی${win.place ? `: «${win.place}»` : ""}!`
									: "درست بود!"}
						</b>
						{/* (a game without points, like a birthday surprise, says nothing about points) */}
						{win.points || win.bonus ? (
							<small>
								+{fa(win.points)} سکه
								{win.bonus ? ` و ${fa(win.bonus)} سکهٔ جایزهٔ پایان` : ""} به
								کیفت اضافه شد.
							</small>
						) : null}
					</div>
				</div>
			) : null}
			{problem ? (
				<p className="my-problem" role="alert">
					<Icon name="circle-alert" /> {problem}
				</p>
			) : null}

			{m.run ? (
				<ol className="my-steps">
					{m.step_list.map((step) => (
						<li key={step.id} className={`bd-panel my-step my-${step.state}`}>
							<div className="my-step-head">
								<span className="my-step-number">
									{step.state === "done" ? (
										<Icon name="check" />
									) : (
										fa(step.number)
									)}
								</span>
								<b>
									{step.state === "done"
										? step.place.name
										: step.state === "current"
											? `مرحلهٔ ${fa(step.number)} از ${fa(m.steps)}`
											: `مرحلهٔ ${fa(step.number)}`}
								</b>
								{step.state === "done" && step.skipped ? <span className="bd-tag my-skipped">رد شد</span> : null}
								{step.points ? (
									<span className="my-step-points">
										{step.state === "current" &&
										step.points_now < step.points ? (
											<s>+{fa(step.points)}</s>
										) : null}
										+
										{fa(
											step.state === "current" ? step.points_now : step.points,
										)}
									</span>
								) : null}
							</div>
							{step.state === "done" ? (
								<>
									<PlaceCard place={step.place} />
									<details className="my-old-clue">
										<summary>سرنخ این مرحله</summary>
										<p>{step.clue}</p>
									</details>
								</>
							) : step.state === "current" ? (
								m.state === "in_progress" ? (
									<>
										{sharesNextAnswer(m, step) ? <p className="my-shared-note">{SHARED_ANSWERS_NOTE}</p> : null}
										<CurrentStep
											step={step}
											lockedIn={lockedIn}
											busy={busy}
											onProve={(p) => void prove(p)}
											onScan={() => setScanning(true)}
											onHint={() => void hint()}
											onSkip={() => void skip()}
										/>
									</>
								) : (
									<>
										<p className="my-clue">{step.clue}</p>
										<p className="my-note">
											{blocked ?? "این معما الان باز نیست."}
										</p>
									</>
								)
							) : (
								<p className="my-locked-text">
									<Icon name="lock-keyhole" /> بعد از حل مرحلهٔ قبل باز می‌شود.
								</p>
							)}
						</li>
					))}
				</ol>
			) : null}

			{finished && !m.creator ? (
				<EmptyState
					icon="trophy"
					title="همهٔ مرحله‌ها را حل کردی"
					text={[
						m.completion_message,
						m.run?.points_earned
							? `${fa(m.run.points_earned)} سکه از این معما گرفتی.`
							: "",
						"محل‌هایی که پیدا کردی همین بالا هستند.",
					]
						.filter(Boolean)
						.join(" ")}
					action={
						<Link className="bd-action" href={R.earn}>
							مأموریت‌های دیگر
						</Link>
					}
				/>
			) : null}
			{scanning ? (
				<QrScanner
					onCode={(t) => void scanned(t)}
					onClose={() => setScanning(false)}
				/>
			) : null}
		</AppShell>
	);
}

function placeOf(
	m: MysteryDetail,
	stepId: string,
): { place: string; found: boolean } {
	const step = m.step_list.find((s) => s.id === stepId);
	return step && step.state === "done"
		? { place: step.place.name, found: step.place.is_place !== false }
		: { place: "", found: true };
}
