"use client";

import { useEffect, useMemo, useRef, useState } from "react";

import Link from "next/link";
import { useRouter } from "next/navigation";

import Icon, { type IconName } from "../Icon";
import { useBackHandler } from "../back";
import { fa } from "../format";
import { LocationError, currentPosition } from "../missions/mystery";
import {
	CopyButton,
	EmptyState,
	LoadState,
	Notice,
	Panel,
	R,
	usePoints,
} from "../ui";
import CreatorShell, { GM } from "./CreatorShell";
import {
	CATEGORY_LABEL,
	type Definition,
	type GameAction,
	type GameFull,
	STAGE_ICON,
	STAGE_LABEL,
	STATUS_LABEL,
	type Stage,
	type StageType,
	fieldsOf,
	gameAction,
	maxRun,
	newStage,
	payFee,
	previewStage,
	saveDraft,
	useAnalytics,
	type ShareInfo,
	useGame,
	useGameBoard,
	useGmOptions,
	useQrCodes,
	useShare,
} from "./api";
import AvailabilitySetup from "./AvailabilitySetup";
import { Field, ImagePick, PointField, lines } from "./fields";
import Personalize, { type ExtraSection } from "./builder/Personalize";
import ShareStep from "./builder/ShareStep";
import StepBar from "./builder/StepBar";
import TestStep from "./builder/TestStep";
import { type BuilderStep, type Section, fieldId, isStep, spotOf } from "./builder/flow";
import BoardSetup from "./BoardSetup";
import NumberInput from "./NumberInput";
import FirstMeetingEditor from "./envelopes/FirstMeetingEditor";
import { Responses, SmsInviteForm } from "./Invites";
import { LeaderList } from "../board";
import { useQueryClient } from "@tanstack/react-query";

import { gameErrorMessage } from "@/api/games/request";

type Tab =
	| "answers"
	| "meeting"
	| "info"
	| "stages"
	| "board"
	| "audience"
	| "rewards"
	| "preview"
	| "publish"
	| "stats";
const TABS: [Tab, string][] = [
	["info", "۱. اطلاعات"],
	["stages", "۲. مرحله‌ها"],
	["board", "۳. رقابت و جدول"],
	["audience", "۴. مخاطب و زمان"],
	["rewards", "۵. جایزه و بودجه"],
	["preview", "۶. امتحان"],
	["publish", "۷. ارسال و انتشار"],
	["stats", "آمار"],
	["answers", "پاسخ‌های بازیکن‌ها"],
];
// «اولین دیدار، از اون طرف میز» (2026-12-05): its own two steps — the three choices, then sending.
const FIRST_MEETING = "first_meeting";
const FM_TABS: [Tab, string][] = [
	["meeting", "۱. سه انتخاب"],
	["publish", "۲. ارسال و لینک بازی"],
	["stats", "آمار"],
	["answers", "پاسخ‌های بازیکن‌ها"],
];
const STAGE_TYPES: StageType[] = [
	"question",
	"choice",
	"puzzle",
	"qr",
	"location",
	"staff",
	"media",
	"reward",
];
const STAGE_HELP: Record<StageType, string> = {
	question: "بازیکن جواب را می‌نویسد.",
	puzzle: "یک معما با جواب مشخص.",
	choice: "یک گزینهٔ درست از چند گزینه.",
	qr: "بازیکن QR محل را اسکن می‌کند (بعد از انتشار چاپش می‌کنی).",
	location: "گوشی بازیکن باید در شعاع محل باشد.",
	staff: "کارکنان محل یک کد به بازیکن می‌گویند.",
	media: "یک متن یا تصویر؛ بازیکن «ادامه» را می‌زند.",
	reward: "یک کد تخفیف یا پیام هدیه نشان داده می‌شود.",
	reveal: "بازیکن یک گزینه را انتخاب می‌کند و بعد جواب سازنده باز می‌شود (درست و غلط ندارد).",
};

/** One stage, editable: what the player reads, how it is solved, and what it shows or gives after. */
function StageCard({
	stage,
	index,
	count,
	open,
	disabled,
	problems,
	onToggle,
	onChange,
	onMove,
	onCopy,
	onDelete,
}: {
	stage: Stage;
	index: number;
	count: number;
	open: boolean;
	disabled: boolean;
	problems: string[];
	onToggle: () => void;
	onChange: (patch: Partial<Stage>) => void;
	onMove: (to: number) => void;
	onCopy: () => void;
	onDelete: () => void;
}) {
	const t = stage.type;
	const answered = t === "question" || t === "puzzle";
	const atPlace =
		t === "qr" || t === "location" || t === "staff" || stage.check_location;
	return (
		<li
			id={`gm-stage-${stage.id}`}
			className={`bd-panel gm-stage ${open ? "gm-stage-open" : ""}`}
			data-problem={problems.length ? true : undefined}
		>
			<div className="gm-stage-head">
				<button
					type="button"
					className="gm-stage-toggle"
					aria-expanded={open}
					onClick={onToggle}
				>
					<span className="gm-stage-num">{fa(index + 1)}</span>
					<Icon name={STAGE_ICON[t] as IconName} />
					<span>
						<b>{stage.title || STAGE_LABEL[t]}</b>
						<small>
							{STAGE_LABEL[t]}
							{stage.points ? ` · ${fa(stage.points)} سکه` : ""}
							{problems.length ? " · نیاز به تکمیل" : ""}
						</small>
					</span>
					<Icon name="chevron-down" />
				</button>
				<div className="gm-stage-tools">
					<button
						type="button"
						aria-label="بالاتر"
						disabled={disabled || index === 0}
						onClick={() => onMove(index - 1)}
					>
						↑
					</button>
					<button
						type="button"
						aria-label="پایین‌تر"
						disabled={disabled || index === count - 1}
						onClick={() => onMove(index + 1)}
					>
						↓
					</button>
					<button
						type="button"
						aria-label="کپی مرحله"
						disabled={disabled}
						onClick={onCopy}
					>
						<Icon name="copy" />
					</button>
					<button
						type="button"
						aria-label="حذف مرحله"
						disabled={disabled}
						onClick={onDelete}
					>
						<Icon name="trash-2" />
					</button>
				</div>
			</div>
			{open ? (
				<div className="gm-stage-body">
					{problems.length ? <Notice>{problems.join(" · ")}</Notice> : null}
					<Field label="نوع مرحله" hint={STAGE_HELP[t]}>
						<select
							value={t}
							disabled={disabled}
							onChange={(e) => {
								const type = e.target.value as StageType;
								onChange(
									type === "choice" && stage.options.length < 2
										? { type, options: ["", ""], answers: [] }
										: { type },
								);
							}}
						>
							{STAGE_TYPES.map((x) => (
								<option key={x} value={x}>
									{STAGE_LABEL[x]}
								</option>
							))}
						</select>
					</Field>
					<Field label="عنوان">
						<input
							value={stage.title}
							maxLength={120}
							disabled={disabled}
							onChange={(e) => onChange({ title: e.target.value })}
						/>
					</Field>
					<Field
						label={t === "media" || t === "reward" ? "متن" : "سرنخ / توضیح"}
						hint={
							atPlace
								? "نام محل را اینجا ننویس؛ بعد از رسیدن نشان داده می‌شود."
								: undefined
						}
					>
						<textarea
							rows={3}
							maxLength={2000}
							value={stage.text}
							disabled={disabled}
							onChange={(e) => onChange({ text: e.target.value })}
						/>
					</Field>
					<ImagePick
						value={stage.image}
						disabled={disabled}
						onChange={(image) => onChange({ image })}
					/>
					{answered || t === "choice" ? (
						<Field label="پرسش">
							<input
								value={stage.question}
								maxLength={200}
								disabled={disabled}
								onChange={(e) => onChange({ question: e.target.value })}
							/>
						</Field>
					) : null}
					{answered ? (
						<>
							<Field
								label="پاسخ درست"
								hint="هر شکل درست در یک خط (مثلاً ۱۳۰۵ و هزار و سیصد و پنج). فاصله و ی/ک فرقی نمی‌کند."
							>
								<textarea
									rows={2}
									value={stage.answers.join("\n")}
									disabled={disabled}
									onChange={(e) => onChange({ answers: lines(e.target.value) })}
								/>
							</Field>
							<Field label="نوع پاسخ">
								<select
									value={stage.answer_type}
									disabled={disabled}
									onChange={(e) =>
										onChange({
											answer_type: e.target.value as "text" | "number",
										})
									}
								>
									<option value="text">متن</option>
									<option value="number">عدد (صفحه‌کلید عددی)</option>
								</select>
							</Field>
						</>
					) : null}
					{t === "choice" ? (
						<fieldset className="gm-options">
							<legend>گزینه‌ها (گزینهٔ درست را علامت بزن)</legend>
							{stage.options.map((o, i) => (
								<div key={i} className="gm-option">
									<input
										type="radio"
										name={`correct-${stage.id}`}
										aria-label={`گزینهٔ ${fa(i + 1)} درست است`}
										checked={!!o && stage.answers[0] === o}
										disabled={disabled || !o}
										onChange={() => onChange({ answers: [o] })}
									/>
									<input
										value={o}
										maxLength={100}
										disabled={disabled}
										placeholder={`گزینهٔ ${fa(i + 1)}`}
										onChange={(e) => {
											const options = [...stage.options];
											const was = options[i];
											options[i] = e.target.value;
											onChange({
												options,
												answers:
													stage.answers[0] === was
														? [e.target.value]
														: stage.answers,
											});
										}}
									/>
									<button
										type="button"
										className="bd-text-btn"
										aria-label="حذف گزینه"
										disabled={disabled || stage.options.length <= 2}
										onClick={() =>
											onChange({
												options: stage.options.filter((_, j) => j !== i),
											})
										}
									>
										<Icon name="x" />
									</button>
								</div>
							))}
							{stage.options.length < 8 ? (
								<button
									type="button"
									className="bd-text-btn"
									disabled={disabled}
									onClick={() => onChange({ options: [...stage.options, ""] })}
								>
									<Icon name="plus" /> گزینهٔ دیگر
								</button>
							) : null}
						</fieldset>
					) : null}
					{t === "qr" ? (
						<label className="gm-check">
							<input
								type="checkbox"
								checked={!!stage.qr_rotating}
								disabled={disabled}
								onChange={(e) => onChange({ qr_rotating: e.target.checked })}
							/>{" "}
							QR متغیر روی نمایشگر محل (امن‌تر: تبلت یا تلویزیون محل هر ۳۰ ثانیه
							QR تازه نشان می‌دهد و عکسش به درد نمی‌خورد؛ فقط این بازدیدها
							«تأییدشده» شمرده می‌شوند)
						</label>
					) : null}
					{t === "staff" ? (
						<Field
							label="کد کارکنان"
							hint="کدی که به کارکنان محل می‌دهی تا به بازیکنی که رسیده بگویند."
						>
							<input
								value={stage.staff_code}
								maxLength={40}
								disabled={disabled}
								onChange={(e) => onChange({ staff_code: e.target.value })}
							/>
						</Field>
					) : null}
					{t === "question" ||
					t === "puzzle" ||
					t === "choice" ||
					t === "staff" ||
					t === "media" ? (
						<label className="gm-check">
							<input
								type="checkbox"
								checked={stage.check_location}
								disabled={disabled}
								onChange={(e) => onChange({ check_location: e.target.checked })}
							/>{" "}
							موقعیت گوشی هم سنجیده شود (بازیکن باید در محل باشد)
						</label>
					) : null}
					{t === "location" || stage.check_location ? (
						<PointField stage={stage} disabled={disabled} set={onChange} />
					) : null}
					{atPlace ? (
						<fieldset className="gm-place">
							<legend>محل (بعد از رسیدن به بازیکن نشان داده می‌شود)</legend>
							<Field label="نام محل یا کسب‌وکار">
								<input
									value={stage.place.name}
									maxLength={120}
									disabled={disabled}
									onChange={(e) =>
										onChange({
											place: { ...stage.place, name: e.target.value },
										})
									}
								/>
							</Field>
							<Field label="نشانی">
								<input
									value={stage.place.address}
									maxLength={250}
									disabled={disabled}
									onChange={(e) =>
										onChange({
											place: { ...stage.place, address: e.target.value },
										})
									}
								/>
							</Field>
							<Field label="معرفی">
								<textarea
									rows={2}
									maxLength={1000}
									value={stage.place.about}
									disabled={disabled}
									onChange={(e) =>
										onChange({
											place: { ...stage.place, about: e.target.value },
										})
									}
								/>
							</Field>
							<Field
								label="پیشنهاد ویژه"
								hint="مثلاً «۱۰٪ تخفیف با نشان دادن همین صفحه»."
							>
								<input
									value={stage.place.offer}
									maxLength={200}
									disabled={disabled}
									onChange={(e) =>
										onChange({
											place: { ...stage.place, offer: e.target.value },
										})
									}
								/>
							</Field>
							<Field label="سایت یا اینستاگرام">
								<input
									value={stage.place.url}
									maxLength={300}
									dir="ltr"
									disabled={disabled}
									onChange={(e) =>
										onChange({ place: { ...stage.place, url: e.target.value } })
									}
								/>
							</Field>
						</fieldset>
					) : null}
					{t !== "media" && t !== "reward" ? (
						<Field
							label="راهنمایی‌ها"
							hint="هر خط یک راهنمایی، از کم به زیاد. هر راهنمایی بخشی از سکهٔ این مرحله را کم می‌کند."
						>
							<textarea
								rows={2}
								value={stage.hints.join("\n")}
								disabled={disabled}
								onChange={(e) =>
									onChange({ hints: lines(e.target.value).slice(0, 6) })
								}
							/>
						</Field>
					) : null}
					<div className="gm-row-2">
						<Field label="سکهٔ این مرحله">
							<NumberInput
								min={0}
								max={500}
								fallback={0}
								value={stage.points}
								disabled={disabled}
								onValue={(n) => onChange({ points: n ?? 0 })}
							/>
						</Field>
						<Field
							label="مهلت (ثانیه، اختیاری)"
							hint="بعد از مهلت، مرحله سکه‌ای ندارد."
						>
							<NumberInput
								min={10}
								max={86400}
								value={stage.time_limit_s}
								disabled={disabled}
								onValue={(n) => onChange({ time_limit_s: n })}
							/>
						</Field>
					</div>
					<Field
						label="کد تخفیف یا هدیه (اختیاری)"
						hint="بعد از حل این مرحله به بازیکن نشان داده می‌شود."
					>
						<input
							value={stage.coupon}
							maxLength={120}
							disabled={disabled}
							onChange={(e) => onChange({ coupon: e.target.value })}
						/>
					</Field>
				</div>
			) : null}
		</li>
	);
}

/** Plays the draft stage by stage; the server checks each answer, nothing is recorded or paid. */
function PreviewRunner({ game }: { game: GameFull }) {
	const d = game.draft;
	const [i, setI] = useState(0);
	const [text, setText] = useState("");
	const [result, setResult] = useState<{
		ok: boolean;
		message: string;
		coupon?: string;
	} | null>(null);
	const [busy, setBusy] = useState(false);
	const [total, setTotal] = useState(0);
	const stage = d.stages[i];
	useEffect(() => {
		setText("");
		setResult(null);
	}, [i]);
	if (!d.stages.length)
		return (
			<EmptyState
				icon="list"
				title="هنوز مرحله‌ای نیست"
				text="اول در «مرحله‌ها» چند مرحله بساز."
			/>
		);
	if (!stage)
		return (
			<EmptyState
				icon="trophy"
				title="بازی تمام شد (امتحانی)"
				text={`${d.completion_message || "پیام پایان را در «جایزه و بودجه» بنویس."} · بازیکن تا ${fa(total + (d.finish_points || 0))} سکه می‌گرفت.`}
				action={
					<button
						type="button"
						className="bd-secondary"
						onClick={() => {
							setI(0);
							setTotal(0);
						}}
					>
						از اول
					</button>
				}
			/>
		);
	const check = async (extra: Record<string, unknown> = {}) => {
		setBusy(true);
		try {
			const r = await previewStage(game.id, {
				stage: stage.id,
				answer: text,
				code: text,
				...extra,
			});
			setResult(r);
			if (r.ok) setTotal((n) => n + (r.points || 0));
		} catch (e) {
			setResult({
				ok: false,
				message: e instanceof LocationError ? e.message : gameErrorMessage(e),
			});
		} finally {
			setBusy(false);
		}
	};
	const t = stage.type;
	const needsHere = t === "location" || stage.check_location;
	return (
		<div className="gm-preview">
			<Notice tone="info">
				حالت امتحانی: هیچ سکه، بازدید یا پرداختی ثبت نمی‌شود. تغییرهای
				ذخیره‌شده را امتحان می‌کنی.
			</Notice>
			<p className="bd-muted">
				مرحلهٔ {fa(i + 1)} از {fa(d.stages.length)} · {STAGE_LABEL[t]}
			</p>
			{stage.title ? <h3>{stage.title}</h3> : null}
			{stage.text ? <p className="my-clue">{stage.text}</p> : null}
			{stage.image ? (
				<img className="my-clue-image" src={`/media/${stage.image}`} alt="" />
			) : null}
			{stage.question ? (
				<p>
					<b>{stage.question}</b>
				</p>
			) : null}
			{t === "choice" ? (
				<div className="gm-choice-grid gm-options-play">
					{stage.options.filter(Boolean).map((o) => (
						<button
							key={o}
							type="button"
							className="gm-choice"
							aria-pressed={text === o}
							onClick={() => setText(o)}
						>
							{o}
						</button>
					))}
				</div>
			) : null}
			{t === "question" || t === "puzzle" || t === "staff" ? (
				<input
					className="gm-preview-input"
					value={text}
					onChange={(e) => setText(e.target.value)}
					placeholder={t === "staff" ? "کد کارکنان" : "جواب"}
					inputMode={stage.answer_type === "number" ? "numeric" : undefined}
				/>
			) : null}
			{!result?.ok ? (
				<div className="bd-actions">
					{needsHere ? (
						<>
							<button
								type="button"
								className="bd-action"
								disabled={busy}
								onClick={() =>
									void currentPosition()
										.then((p) => check(p))
										.catch((e) =>
											setResult({
												ok: false,
												message:
													e instanceof LocationError
														? e.message
														: "موقعیت پیدا نشد.",
											}),
										)
								}
							>
								<Icon name="map-pin" /> سنجش موقعیت من
							</button>
							<button
								type="button"
								className="bd-secondary"
								disabled={busy}
								onClick={() => void check({ simulate_location: true })}
							>
								فرض کن رسیده‌ام
							</button>
						</>
					) : (
						<button
							type="button"
							className="bd-action"
							disabled={
								busy ||
								((t === "question" ||
									t === "puzzle" ||
									t === "staff" ||
									t === "choice") &&
									!text.trim())
							}
							onClick={() => void check()}
						>
							{t === "qr"
								? "فرض کن QR را اسکن کردم"
								: t === "media" || t === "reward"
									? "ادامه"
									: "ثبت"}
						</button>
					)}
				</div>
			) : null}
			{result ? (
				<Notice tone={result.ok ? "ok" : "warn"}>
					{result.message}
					{result.ok && stage.points ? ` +${fa(stage.points)} سکه.` : ""}
					{result.ok && result.coupon ? ` کد هدیه: ${result.coupon}` : ""}
				</Notice>
			) : null}
			{result?.ok ? (
				<button type="button" className="bd-action" onClick={() => setI(i + 1)}>
					مرحلهٔ بعد <Icon name="arrow-left" />
				</button>
			) : null}
		</div>
	);
}

function dateTimeText(iso: string) {
	return new Intl.DateTimeFormat("fa-IR", { dateStyle: "medium", timeStyle: "short" }).format(new Date(iso));
}

/** Which part of a stage a problem is about (the server's path after "stages.<n>."). */
const FIELD_NAME: Record<string, string> = {
	id: "شناسهٔ مرحله",
	text: "متن یا سرنخ",
	question: "پرسش",
	answers: "پاسخ درست",
	options: "گزینه‌ها",
	staff_code: "کد کارکنان",
	lat: "مختصات محل",
	lng: "مختصات محل",
	"place.name": "نام محل",
};
/** Where a game-level problem is fixed: its step of the editor and a name for it. */
const SECTION_OF: [RegExp, Tab, string][] = [
	[/^title$/, "info", "اطلاعات · عنوان بازی"],
	[/^first_meeting\./, "meeting", "سه انتخاب"],
	[/^(stages|images)$/, "stages", "مرحله‌ها"],
	[/^leaderboard\./, "board", "رقابت و جدول"],
	[/^audience\./, "audience", "مخاطب"],
	[/^(starts_at|ends_at|availability\.)/, "audience", "زمان بازی و پایان آن"],
	[/^(budget_points|finish_points|hint_penalty)$/, "rewards", "جایزه و بودجه"],
];
/** A stage's own title, unless it is just the automatic «مرحلهٔ N» (that says nothing). */
function stageName(s: Stage | undefined): string {
	const title = (s?.title ?? "").trim();
	return title && !/^مرحلهٔ\s*[0-9۰-۹]+$/.test(title) ? `«${title}»` : "";
}

/** What is still missing, grouped: each stage once (number, kind, name) with the parts to fill in;
 * then the game's other steps. Each line opens the place to fix it. */
function ProblemList({ problems, d, go }: { problems: Record<string, string>; d: Definition; go: (tab: Tab, stageId?: string) => void }) {
	const byStage = new Map<number, [string, string][]>();
	const other: [string, string, Tab, string][] = [];
	for (const [k, msg] of Object.entries(problems)) {
		const m = k.match(/^stages\.(\d+)\.?(.*)$/);
		if (m) {
			const list = byStage.get(Number(m[1])) ?? [];
			const field = FIELD_NAME[m[2]] ?? "";
			if (!list.some(([f, x]) => f === field && x === msg)) list.push([field, msg]);
			byStage.set(Number(m[1]), list);
			continue;
		}
		const [, tab, name] = SECTION_OF.find(([re]) => re.test(k)) ?? [null, "info" as Tab, "اطلاعات"];
		other.push([k, msg, tab, name]);
	}
	return (
		<div className="gm-problems">
			<b>قبل از ارسال، این‌ها را کامل کن:</b>
			<ul>
				{[...byStage.entries()]
					.sort(([a], [b]) => a - b)
					.map(([i, items]) => {
						const s = d.stages[i];
						return (
							<li key={`s${i}`}>
								<button type="button" className="gm-problem-head" onClick={() => go("stages", s?.id)}>
									مرحلهٔ {fa(i + 1)}
									{s ? ` · ${STAGE_LABEL[s.type]}` : ""} {stageName(s)}
								</button>
								<ul>
									{items.map(([field, msg]) => (
										<li key={field + msg}>
											<button type="button" className="gm-problem" onClick={() => go("stages", s?.id)}>
												{field ? <b>{field}: </b> : null}
												{msg}
											</button>
										</li>
									))}
								</ul>
							</li>
						);
					})}
				{other.map(([k, msg, tab, name]) => (
					<li key={k}>
						<button type="button" className="gm-problem" onClick={() => go(tab)}>
							<b>{name}: </b>
							{msg}
						</button>
					</li>
				))}
			</ul>
			<small className="bd-muted">روی هر مورد بزنی، همان‌جا باز می‌شود.</small>
		</div>
	);
}

function Stats({ id }: { id: string }) {
	const { data, isLoading, error, refetch } = useAnalytics(id);
	const a = data?.result?.analytics;
	if (!a)
		return <LoadState loading={isLoading} error={error} onRetry={refetch} />;
	const top = Math.max(1, ...a.stages.map((s) => s.total));
	return (
		<>
			<div className="gm-stats">
				{(
					[
						["وارد شده‌اند", a.enrolled ?? a.started, "user-plus", "بازی را شروع کرده‌اند (ثبت‌نام)"],
						["مرحله حل کرده‌اند", a.started_playing ?? a.started, "users", "دست‌کم یک مرحله را درست حل کرده‌اند"],
						["فعال", a.active ?? 0, "zap", "در ۷ روز گذشته پیش رفته‌اند و هنوز تمام نکرده‌اند"],
						["تمام کرده‌اند", a.completed_players ?? a.completed, "trophy", ""],
						["درصد پایان", a.completion_rate ?? 0, "flag", "از کسانی که وارد شده‌اند"],
						["میانگین پیشرفت", a.average_progress ?? 0, "arrow-up-right", "درصد"],
						["مرحله‌های حل‌شده", a.stage_completions ?? 0, "check", "همهٔ اثبات‌های معتبر"],
						["بازدید تأییدشده", a.verified_visits ?? 0, "badge-check", "اسکن QR نمایشگر محل"],
						["کد هدیهٔ دریافت‌شده", a.reward_claims ?? 0, "gift", ""],
						["سکهٔ پرداخت‌شده", a.budget.spent, "coins", "هزینهٔ کمپین"],
						["بودجهٔ مانده", a.budget.left, "wallet", ""],
					] as [string, number, IconName, string][]
				).map(([label, n, icon, hint]) => (
					<div key={label} className="bd-panel gm-stat" title={hint || undefined}>
						<Icon name={icon} />
						<b>{fa(n)}{label === "درصد پایان" || label === "میانگین پیشرفت" ? "٪" : ""}</b>
						<small>{label}</small>
					</div>
				))}
			</div>
			<small className="bd-muted">دورهٔ {fa(a.edition ?? 1)} · «وارد شده»، «مرحله حل کرده»، «فعال» و «تمام کرده» چهار گروه جدا هستند.</small>
			<Panel title="هر مرحله">
				<ul className="gm-bars">
					{a.stages.map((s, i) => (
						<li key={s.order}>
							<span>
								{fa(s.order)}. {s.place}
								{s.verified_visit ? (
									<em> · بازدید تأییدشده (QR نمایشگر)</em>
								) : s.qr_printed ? (
									<em className="gm-printed"> · اسکن QR چاپی</em>
								) : null}
							</span>
							<span className="gm-bar" aria-hidden="true">
								<i style={{ width: `${(s.total / top) * 100}%` }} />
							</span>
							<b>{fa(s.total)}</b>
							{a.drop_off?.[i] ? <small className="gm-drop">ریزش {fa(a.drop_off[i])}٪</small> : null}
						</li>
					))}
				</ul>
				<small className="bd-muted">
					فقط اسکن QR نمایشگرِ محل «بازدید تأییدشده» است؛ QR چاپی را می‌شود عکس
					گرفت و فرستاد، و موقعیت گوشی یا جواب درست نشانهٔ رسیدن است، نه اثبات
					آن. آمار جمعی است و اطلاعات شخصی بازیکنان نشان داده نمی‌شود.
				</small>
			</Panel>
			{a.leaderboard && a.leaderboard !== "none" ? <CreatorBoard id={id} /> : null}
		</>
	);
}

/** The game's leaderboard as its creator sees it (names masked unless a player chose otherwise). */
function CreatorBoard({ id }: { id: string }) {
	const { data } = useGameBoard(id);
	const b = data?.result?.board;
	if (!b?.rows) return null;
	return (
		<Panel title={b.final ? "جدول رده‌بندی (نتیجهٔ نهایی)" : "جدول رده‌بندی"}>
			<p className="bd-muted">
				{fa(b.totals.players)} شرکت‌کننده · {fa(b.totals.finishers)} نفر تمام کردند{b.config.rules ? ` · ${b.config.rules}` : ""}
			</p>
			{b.rows.length ? <LeaderList rows={b.rows} show={{ ...b.config.show, rank: true }} /> : <p className="bd-muted">هنوز کسی در جدول نیست.</p>}
		</Panel>
	);
}

/** The editor of one game: a step-by-step wizard, saved as you type. */
export default function Editor({ id }: { id: string }) {
	const router = useRouter();
	const queryClient = useQueryClient();
	const { data, isLoading, error, refetch } = useGame(id);
	const share = useShare(id);
	const options = useGmOptions();
	const [edition, setEdition] = useState<"continue" | "new">("continue");
	const server = data?.result?.game ?? null;
	const points = usePoints();
	const [draft, setDraft] = useState<Definition | null>(null);
	const [tab, setTab] = useState<Tab>("info");
	const [open, setOpen] = useState<string | null>(null);
	const [save, setSave] = useState<{
		state: "idle" | "pending" | "saving" | "saved" | "failed";
		at?: string;
		error?: string;
	}>({ state: "idle" });
	const [problems, setProblems] = useState<Record<string, string>>({});
	const [action, setAction] = useState<{
		busy: GameAction | null;
		message: string | null;
		ok?: boolean;
	}>({ busy: null, message: null });
	const [asking, setAsking] = useState<GameAction | null>(null);
	// The personal builder (2026-12-11): its step, the one stage being tested alone, the open section,
	// and «ویرایشگر کامل» (the tabs, for what the builder does not show).
	const [step, setStepState] = useState<Exclude<BuilderStep, "choose">>("personalize");
	const [testOnly, setTestOnly] = useState<string | null>(null);
	const [openSection, setOpenSection] = useState<Section | null>(null);
	const [fullView, setFullView] = useState(false);
	const [stepProblem, setStepProblem] = useState<string | null>(null);
	const timer = useRef<number>(0);
	const latest = useRef<Definition | null>(null);

	useEffect(() => {
		if (server && !draft) {
			setDraft(server.draft);
			setProblems(server.problems);
			if (server.template === FIRST_MEETING) setTab("meeting");
			const q = new URLSearchParams(window.location.search);
			setFullView(q.get("view") === "full");
			const asked = q.get("step");
			const fresh = server.status === "draft" && server.latest_version?.status !== "approved";
			setStepState(isStep(asked) && asked !== "test" ? asked : fresh || server.status === "changes_requested" ? "personalize" : "share");
		}
	}, [server, draft]);

	const locked =
		!server ||
		server.status === "submitted" ||
		server.status === "archived" ||
		server.latest_version?.status === "submitted" ||
		// (while an action runs: typing now would not be in what it sends)
		!!action.busy;
	// The game's status as last shown: a save that changes it (approved → draft) reloads the game.
	const shownStatus = useRef<string | undefined>(undefined);
	shownStatus.current = server?.status;

	// Saves go out one after another (never two at once, never an older one last). An edit stays
	// pending until the server has it: a failed save keeps it, and is tried again.
	const saving = useRef<Promise<boolean>>(Promise.resolve(true));
	const flush = (): Promise<boolean> => {
		saving.current = saving.current.then(async () => {
			const d = latest.current;
			if (!d) return true;
			setSave({ state: "saving" });
			try {
				const { game } = await saveDraft(id, d);
				if (latest.current === d) latest.current = null; // (newer typing waits for its own save)
				setProblems(game.problems);
				if (game.status && game.status !== shownStatus.current) void refetch();
				// Switching between public and private changes what there is to share.
				const kind = share.data?.result?.kind;
				if (kind && kind !== (d.access === "private" ? "invite" : "public")) void share.refetch();
				setSave(latest.current ? { state: "pending" } : { state: "saved", at: new Date().toISOString() });
				return true;
			} catch (e) {
				setSave({ state: "failed", error: gameErrorMessage(e) });
				return false;
			}
		});
		return saving.current;
	};
	/** Everything typed is on the server (false: a save failed, the edits are still here). */
	const saveAll = async (): Promise<boolean> => {
		window.clearTimeout(timer.current);
		for (let i = 0; i < 3; i++) {
			if (!(await flush())) return false;
			if (!latest.current) return true;
		}
		return !latest.current;
	};

	const update = (next: Definition) => {
		setDraft(next);
		latest.current = next;
		setSave({ state: "pending" });
		window.clearTimeout(timer.current);
		timer.current = window.setTimeout(() => void flush(), 1200);
	};

	// Nothing typed is lost: a pending save goes out before leaving, and the browser asks meanwhile.
	useEffect(() => {
		const onLeave = (e: BeforeUnloadEvent) => {
			if (latest.current) {
				void flush();
				e.preventDefault();
			}
		};
		window.addEventListener("beforeunload", onLeave);
		return () => {
			window.removeEventListener("beforeunload", onLeave);
			if (latest.current) void flush();
		};
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, []);
	useBackHandler(!!asking, () => setAsking(null));
	// While Bordino reviews it (automatic approval takes about a minute), the game is read again now and
	// then: its approval shows without reloading the page.
	const inReview = server?.status === "submitted" || server?.latest_version?.status === "submitted";
	useEffect(() => {
		if (!inReview) return undefined;
		const t = window.setInterval(() => void refetch(), 15_000);
		return () => window.clearInterval(t);
	}, [inReview, refetch]);

	const stageProblems = useMemo(() => {
		const out: Record<number, string[]> = {};
		for (const [k, v] of Object.entries(problems)) {
			const m = k.match(/^stages\.(\d+)/);
			if (m) (out[Number(m[1])] ??= []).push(v);
		}
		return out;
	}, [problems]);

	if (!server || !draft) {
		return (
			<CreatorShell nav="games" title="ویرایش بازی">
				<LoadState loading={isLoading} error={error} onRetry={refetch} />
			</CreatorShell>
		);
	}
	const d = draft;
	const set = (patch: Partial<Definition>) => update({ ...d, ...patch });
	// (its stages are built on the server from its choices: their checks are the choices' own)
	const fm = server.template === FIRST_MEETING && !!d.first_meeting;
	const shownProblems = fm ? Object.fromEntries(Object.entries(problems).filter(([k]) => !k.startsWith("stages"))) : problems;
	const setStage = (i: number, patch: Partial<Stage>) =>
		update({
			...d,
			stages: d.stages.map((s, j) => (j === i ? { ...s, ...patch } : s)),
		});
	const live = ["published", "scheduled", "paused"].includes(server.status);
	const run = maxRun(d);
	const funded = run > 0 ? Math.floor((d.budget_points || 0) / run) : null;

	const act = async (a: GameAction) => {
		setAsking(null);
		// The action works on what the server has: never on an older draft than the one on screen.
		if (!(await saveAll())) {
			setAction({ busy: null, message: "آخرین تغییرات ذخیره نشد؛ اول ذخیره را دوباره امتحان کن.", ok: false });
			return;
		}
		setAction({ busy: a, message: null });
		try {
			const { game } = await gameAction(id, a, a === "publish" ? { new_edition: edition === "new" } : {});
			if (a === "duplicate" && game) {
				router.push(GM.game(game.id));
				return;
			}
			if (game) {
				setProblems(game.problems);
				if (a === "submit" && !latest.current) setDraft(game.draft); // (never over newer typing)
			}
			const done: Record<GameAction, string> = {
				submit: "برای بررسی فرستاده شد. نتیجه را خبر می‌دهیم.",
				publish: "منتشر شد! حالا بازیکنان آن را می‌بینند.",
				pause: "متوقف شد.",
				resume: "دوباره باز شد.",
				archive: "بایگانی شد؛ باقی‌ماندهٔ بودجه به کیفت برگشت.",
				duplicate: "",
				"ai-write": "",
			};
			setAction({ busy: null, message: done[a], ok: true });
			void queryClient.invalidateQueries();
		} catch (e) {
			const fields = fieldsOf(e);
			if (Object.keys(fields).length) setProblems(fields);
			setAction({ busy: null, message: gameErrorMessage(e), ok: false });
		}
	};

	const pay = async () => {
		setAction({ busy: "publish", message: null });
		try {
			const { payment_url } = await payFee(id);
			window.location.assign(payment_url);
		} catch (e) {
			setAction({ busy: null, message: gameErrorMessage(e), ok: false });
		}
	};

	const v = server.latest_version;
	// The approved version is what «انتشار» publishes; the draft was changed after it was approved.
	const editedAfterApproval = v?.status === "approved" && server.status === "draft";
	const saveText =
		save.state === "pending"
			? "تغییرات ذخیره‌نشده"
			: save.state === "saving"
				? "در حال ذخیره…"
			: save.state === "saved"
				? `ذخیره شد (${new Intl.DateTimeFormat("fa-IR", { hour: "2-digit", minute: "2-digit" }).format(new Date(save.at!))})`
				: save.state === "failed"
					? `ذخیره نشد: ${save.error}`
					: server.draft_saved_at
						? "همه چیز ذخیره است"
						: "";

	const boardBody = (
		<>
					<BoardSetup
						value={d.leaderboard ?? { preset: "none" }}
						options={options.data?.result}
						category={server.category}
						stages={d.stages.length}
						disabled={locked}
						onChange={(leaderboard) => set({ leaderboard })}
					/>
		</>
	);
	const audienceBody = (
		<>
					<Field
						label="دسترسی"
						hint={
							server.public_allowed
								? "بردینو اجازه داده این بازی برای همه نمایش داده شود؛ می‌توانی خصوصی هم نگهش داری."
								: "بازی‌ها خصوصی‌اند: فقط کسی که لینک دعوت را دارد بازی می‌کند. برای نمایش در گیمنت برای همه، از پشتیبانی بردینو بخواه."
						}
					>
						<select
							value={d.access}
							disabled={locked || !server.public_allowed}
							onChange={(e) =>
								set({ access: e.target.value as "public" | "private" })
							}
						>
							{server.public_allowed ? <option value="public">عمومی (در گیمنت و دریافت سکه)</option> : null}
							<option value="private">خصوصی (فقط با لینک دعوت)</option>
						</select>
					</Field>
					<div className="gm-row-2">
						<Field label="حداقل سن (اختیاری)">
							<NumberInput
								min={7}
								max={120}
								id={fieldId("audience.age_min")}
								value={d.audience.age_min}
								disabled={locked}
								onValue={(n) => set({ audience: { ...d.audience, age_min: n } })}
							/>
						</Field>
						<Field label="حداکثر سن (اختیاری)">
							<NumberInput
								min={7}
								max={120}
								id={fieldId("audience.age_max")}
								value={d.audience.age_max}
								disabled={locked}
								onValue={(n) => set({ audience: { ...d.audience, age_max: n } })}
							/>
						</Field>
					</div>
					<Field
						label="مخاطب"
						hint="بر اساس اطلاعاتی که خود بازیکن در پروفایلش وارد کرده؛ بازیکن بدون آن اطلاعات، بازی‌های محدودشده را نمی‌بیند."
					>
						<select
							id={fieldId("audience.gender")}
								value={d.audience.gender}
							disabled={locked}
							onChange={(e) =>
								set({
									audience: {
										...d.audience,
										gender: e.target.value as "" | "M" | "F",
									},
								})
							}
						>
							<option value="">همه</option>
							<option value="F">خانم‌ها</option>
							<option value="M">آقایان</option>
						</select>
					</Field>
		</>
	);
	const scheduleBody = (
		<>
					<AvailabilitySetup
						d={d}
						options={options.data?.result}
						category={server.category}
						disabled={locked}
						set={set}
					/>
		</>
	);
	const rewardsTop = (
		<>
					<div className="gm-row-2">
						<Field label="جایزهٔ پایان (سکه)">
							<NumberInput
								min={0}
								max={500}
								fallback={0}
								id={fieldId("finish_points")}
								value={d.finish_points}
								disabled={locked}
								onValue={(n) => set({ finish_points: n ?? 0 })}
							/>
						</Field>
						<Field label="هزینهٔ هر راهنمایی (درصد)">
							<NumberInput
								min={0}
								max={100}
								fallback={0}
								id={fieldId("hint_penalty")}
								value={d.hint_penalty}
								disabled={locked}
								onValue={(n) => set({ hint_penalty: n ?? 0 })}
							/>
						</Field>
					</div>
		</>
	);
	const completionField = (
		<>
					<Field
						label="پیام پایان"
						hint="بعد از آخرین مرحله به بازیکن نشان داده می‌شود."
					>
						<textarea
							rows={2}
							maxLength={1000}
							value={d.completion_message}
							disabled={locked}
							onChange={(e) => set({ completion_message: e.target.value })}
						/>
					</Field>
		</>
	);
	const rewardsBottom = (
		<>
					<Field
						label="بودجهٔ سکهٔ جایزه‌ها"
						hint="هنگام انتشار از کیف تو کنار گذاشته می‌شود؛ باقی‌مانده در پایان بازی برمی‌گردد."
					>
						<NumberInput
							min={0}
							max={10000000}
							fallback={0}
							id={fieldId("budget_points")}
								value={d.budget_points}
							disabled={locked}
							onValue={(n) => set({ budget_points: n ?? 0 })}
						/>
					</Field>
					<ul className="gm-budget-facts">
						<li>
							بیشترین جایزهٔ یک بازیکن: <b>{fa(run)}</b> سکه
						</li>
						<li>
							{funded === null ? (
								"این بازی سکه‌ای نمی‌دهد؛ بودجه لازم نیست."
							) : (
								<>
									این بودجه جایزهٔ کامل <b>{fa(funded)}</b> بازیکن را می‌پردازد.
								</>
							)}
						</li>
						<li>
							موجودی سکهٔ تو: <b>{fa(points.points ?? 0)}</b>
						</li>
					</ul>
					{run > 0 && (d.budget_points || 0) < run ? (
						<Notice>
							بودجه دست‌کم باید به اندازهٔ جایزهٔ یک بازیکن ({fa(run)}) باشد.
						</Notice>
					) : null}
		</>
	);
	// (the personal steps call it «فعال کردن»: the creator turns the approved game on; same action)
	const stepsView = server.category === "personal" && !fullView;
	const publishWord = stepsView ? "فعال کردن بازی" : "انتشار بازی";
	const publishBlock = v?.status === "approved" ? (
		<div className="gm-publish">
							<p>
								بردینو این نسخه را تأیید کرده است.
								{v.fee_toman
									? ` هزینهٔ انتشار: ${fa(v.fee_toman)} تومان${v.fee_paid ? " (پرداخت شد)" : ""}.`
									: " انتشار هزینه‌ای ندارد."}
								{v.budget_points
									? ` با انتشار، ${fa(v.budget_points)} سکه برای جایزه‌ها از کیفت کنار گذاشته می‌شود.`
									: ""}
							</p>
							{editedAfterApproval ? (
								<Notice tone="warn">
									بعد از تأیید، بازی را تغییر داده‌ای. «انتشار» همان نسخهٔ تأییدشده (نسخهٔ {fa(v.number)}) را منتشر
									می‌کند، نه تغییرات تازه را؛ برای انتشار تغییرات، اول آن‌ها را برای بررسی بفرست.
								</Notice>
							) : null}
							{server.next_publish === "continue" ? (
								<div className="gm-choice-grid" role="radiogroup" aria-label="دورهٔ بازی">
									<button type="button" role="radio" aria-checked={edition === "continue"} className="gm-choice" onClick={() => setEdition("continue")}>
										<b>ادامهٔ همین دوره</b>
										<small>تمدید یا اصلاح: بازیکنان و جدول همین دوره ادامه پیدا می‌کنند؛ کسی دوباره از اول بازی نمی‌کند.</small>
									</button>
									<button type="button" role="radio" aria-checked={edition === "new"} className="gm-choice" onClick={() => setEdition("new")}>
										<b>دورهٔ تازه</b>
										<small>همه می‌توانند دوباره بازی کنند و جدول تازه شروع می‌شود؛ نتیجهٔ دورهٔ {fa(server.edition)} همان‌طور می‌ماند.</small>
									</button>
								</div>
							) : server.next_publish === "new_only" ? (
								<Notice tone="info">
									دورهٔ {fa(server.edition)} تمام شده و نتیجه‌اش ثبت شده است؛ این انتشار دورهٔ {fa(server.edition + 1)} را شروع می‌کند (بازیکنان و جدول تازه).
								</Notice>
							) : null}
							{v.fee_toman && !v.fee_paid ? (
								<button
									type="button"
									className="bd-action"
									disabled={!!action.busy}
									onClick={() => void pay()}
								>
									<Icon name="banknote" /> پرداخت هزینهٔ انتشار (
									{fa(v.fee_toman)} تومان)
								</button>
							) : asking === "publish" ? (
								<div className="my-hint-ask">
									<span>
										مطمئنی؟ بازی برای بازیکنان باز می‌شود (لینک دعوت از همین لحظه کار می‌کند)
										{v.budget_points
											? ` و ${fa(v.budget_points)} سکه کنار گذاشته می‌شود`
											: ""}
										.
									</span>
									<button
										type="button"
										className="bd-action"
										disabled={!!action.busy}
										onClick={() => void act("publish")}
									>
										{stepsView ? "فعالش کن" : "انتشار"}
									</button>
									<button
										type="button"
										className="bd-secondary"
										onClick={() => setAsking(null)}
									>
										نه
									</button>
								</div>
							) : (
								<button
									type="button"
									className="bd-action"
									disabled={!!action.busy}
									onClick={() => setAsking("publish")}
								>
									<Icon name="rocket" /> {publishWord}
								</button>
							)}
						</div>
	) : null;
	const secondaryActions = (
		<>
					<div className="gm-secondary-actions">
						<button
							type="button"
							className="bd-text-btn"
							disabled={!!action.busy}
							onClick={() => void act("duplicate")}
						>
							<Icon name="copy" /> کپی این بازی
						</button>
						{server.status !== "archived" ? (
							asking === "archive" ? (
								<div className="my-hint-ask">
									<span>
										بایگانی یعنی پایان بازی برای همه؛ باقی‌ماندهٔ بودجه
										برمی‌گردد. ادامه؟
									</span>
									<button
										type="button"
										className="bd-action"
										onClick={() => void act("archive")}
									>
										بایگانی
									</button>
									<button
										type="button"
										className="bd-secondary"
										onClick={() => setAsking(null)}
									>
										نه
									</button>
								</div>
							) : (
								<button
									type="button"
									className="bd-text-btn"
									disabled={!!action.busy}
									onClick={() => setAsking("archive")}
								>
									<Icon name="inbox" /> بایگانی
								</button>
							)
						) : null}
					</div>
		</>
	);
	// ── the personal builder (2026-12-11): four steps instead of the tabs ──
	if (server.category === "personal" && !fullView) {
		const toUrl = (next: string) => window.history.replaceState(window.history.state, "", `${window.location.pathname}?step=${next}`);
		const goStep = async (next: BuilderStep, only: string | null = null) => {
			if (next === "choose") return;
			setStepProblem(null);
			if (next === "test" && !(await saveAll())) {
				setStepProblem("آخرین تغییرها ذخیره نشد؛ اول ذخیره را درست کن، بعد امتحان کن.");
				return;
			}
			setTestOnly(next === "test" ? only : null);
			setStepState(next);
			toUrl(next);
			window.scrollTo({ top: 0 });
		};
		/** A problem's link: the field itself, opened and focused (its stage, or its section). */
		const goTo = (path: string) => {
			const spot = spotOf(path, d);
			setStepState("personalize");
			toUrl("personalize");
			if (spot.kind === "stage") setOpen(spot.stage);
			if (spot.kind === "section") setOpenSection(spot.section);
			const target = spot.kind === "section" && !spot.id ? `gmb-sec-${spot.section}` : spot.id;
			window.setTimeout(() => {
				const el = document.getElementById(target ?? "") ?? (spot.kind === "stage" ? document.getElementById(`gm-stage-${spot.stage}`) : null);
				el?.scrollIntoView({ block: "center" });
				el?.focus({ preventScroll: true });
			}, 150);
		};
		const lb = d.leaderboard?.preset ?? "none";
		const a = d.availability;
		const skipReason =
			d.stages.some((x) => x.points) || d.finish_points || d.budget_points
				? "تا وقتی بازی سکه جایزه می‌دهد، رد شدن ممکن نیست."
				: lb !== "none"
					? "تا وقتی بازی جدول رده‌بندی دارد، رد شدن ممکن نیست."
					: "";
		const sections: ExtraSection[] = [
			{ key: "board", title: "رقابت و جدول", summary: lb === "none" ? "بدون جدول رده‌بندی" : "جدول رده‌بندی روشن است", body: boardBody },
			{
				key: "schedule",
				title: "زمان‌بندی",
				summary: [
					d.starts_at ? `شروع ${dateTimeText(d.starts_at)}` : "از لحظهٔ فعال شدن",
					a.expiry === "none" ? "بدون پایان خودکار" : a.expiry === "date" && d.ends_at ? `تا ${dateTimeText(d.ends_at)}` : a.duration_value ? `${fa(a.duration_value)} ${a.duration_unit === "months" ? "ماه" : "روز"} باز می‌ماند` : "",
					d.capacity ? `حداکثر ${fa(d.capacity)} نفر` : "",
				]
					.filter(Boolean)
					.join("، "),
				body: scheduleBody,
			},
			{
				key: "audience",
				title: "مخاطب",
				summary: [
					d.access === "private" ? "خصوصی؛ فقط با لینک" : "عمومی",
					d.audience.age_min || d.audience.age_max ? `سن ${fa(d.audience.age_min ?? 7)} تا ${d.audience.age_max ? fa(d.audience.age_max) : "…"}` : "",
					d.audience.gender ? (d.audience.gender === "F" ? "خانم‌ها" : "آقایان") : "",
				]
					.filter(Boolean)
					.join("، "),
				body: audienceBody,
			},
			{
				key: "rewards",
				title: "جایزه و بودجه",
				summary: run > 0 ? `تا ${fa(run)} سکه برای هر نفر، بودجه ${fa(d.budget_points || 0)}` : "بدون سکه؛ یک هدیه است",
				body: (
					<>
						{rewardsTop}
						{rewardsBottom}
					</>
				),
			},
		];
		const saveLine = (
			<span className={`gm-save gm-save-${save.state}`} role="status">
				{saveText}
			</span>
		);
		return (
			<CreatorShell nav="games" title={d.title || "بازی بی‌نام"} actions={<span className={`bd-tag gm-st-${server.status}`}>{STATUS_LABEL[server.status]}</span>}>
				<div className="gmb-top">
					<Link href={GM.games} className="my-back">
						<Icon name="arrow-left" /> بازی‌های من
					</Link>
					{saveLine}
					<a className="bd-text-btn gmb-full" href={`${GM.game(server.id)}?view=full`}>
						<Icon name="sliders-horizontal" /> ویرایشگر کامل
					</a>
				</div>
				<StepBar current={step} reachable={["choose", "personalize", "test", "share"]} onGo={(x) => void goStep(x)} chooseHref={`${GM.create}?category=personal`} />
				{stepProblem ? <Notice>{stepProblem}</Notice> : null}
				{save.state === "failed" ? (
					<Notice>
						{saveText}{" "}
						<button type="button" className="bd-text-btn" onClick={() => void saveAll()}>
							دوباره امتحان کن
						</button>
					</Notice>
				) : null}
				{locked && step === "personalize" && server.status !== "archived" ? <Notice tone="info">این چالش در بررسی بردینو است و تا پایان بررسی ویرایش نمی‌شود.</Notice> : null}
				{step === "personalize" ? (
					fm && d.first_meeting ? (
						<FirstMeetingEditor
							choices={d.first_meeting}
							title={d.title}
							locked={locked}
							problems={shownProblems}
							onChange={(first_meeting) => set({ first_meeting })}
							onTitle={(title) => set({ title })}
							onNext={() => void goStep("test")}
						/>
					) : (
						<Personalize
							template={server.template}
							d={d}
							update={update}
							locked={locked}
							problems={shownProblems}
							open={open}
							setOpen={setOpen}
							openSection={openSection}
							setOpenSection={setOpenSection}
							sections={sections}
							skipReason={skipReason}
							onTestStage={(stageId) => void goStep("test", stageId)}
							onNext={() => void goStep("test")}
							saveLine={saveLine}
						/>
					)
				) : null}
				{step === "test" ? (
					<TestStep
						gameId={server.id}
						d={d}
						only={testOnly}
						onEdit={(stageId) => {
							if (stageId) setOpen(stageId);
							void goStep("personalize");
							if (stageId) window.setTimeout(() => document.getElementById(`gm-stage-${stageId}`)?.scrollIntoView({ block: "start" }), 150);
						}}
						onWhole={() => void goStep("test")}
						onNext={() => void goStep("share")}
					/>
				) : null}
				{step === "share" ? (
					<ShareStep
						game={server}
						d={d}
						summary={[
							["عنوان", d.title || "بی‌نام"],
							["مرحله‌ها", `${fa(d.stages.length)} مرحله`],
							["دسترسی", d.access === "private" ? "خصوصی؛ فقط با لینک دعوت" : "عمومی"],
							["زمان", sections.find((x) => x.key === "schedule")?.summary || "از لحظهٔ فعال شدن"],
							[
								"هزینهٔ انتشار",
								v && (v.status === "approved" || v.status === "published")
									? v.fee_toman
										? `${fa(v.fee_toman)} تومان${v.fee_paid ? " (پرداخت شد)" : ""}`
										: "رایگان"
									: "بعد از تأیید بردینو معلوم می‌شود؛ پیش از فعال کردن آن را می‌بینی",
							],
							[
								"بودجهٔ جایزه",
								(v && (v.status === "approved" || v.status === "published") ? (v.budget_points ?? d.budget_points) : d.budget_points)
									? `${fa((v && (v.status === "approved" || v.status === "published") ? (v.budget_points ?? d.budget_points) : d.budget_points) || 0)} سکه از کیفت کنار گذاشته می‌شود`
									: "بدون جایزهٔ سکه‌ای",
							],
						]}
						problems={shownProblems}
						locked={locked}
						busy={!!action.busy}
						message={action.message ? <Notice tone={action.ok ? "ok" : "warn"}>{action.message}</Notice> : null}
						onSubmit={() => void act("submit")}
						onGo={goTo}
						onEdit={() => void goStep("personalize")}
						publish={publishBlock}
						share={<ShareBox info={share.data?.result} title={d.title} gameId={server.id} copyLabel="کپی لینک دعوت" />}
						live={
							live ? (
								<>
									<LiveTools game={server} busy={action.busy} onAct={(x) => void act(x)} />
									{d.access === "private" ? (
										<section className="bd-panel gmb-status" aria-label="پاسخ‌های بازیکن‌ها">
											<Responses gameId={server.id} />
										</section>
									) : null}
								</>
							) : null
						}
						more={secondaryActions}
					/>
				) : null}
			</CreatorShell>
		);
	}

	return (
		<CreatorShell
			nav="games"
			title={d.title || "بازی بی‌نام"}
			actions={
				<span className={`bd-tag gm-st-${server.status}`}>
					{STATUS_LABEL[server.status]}
				</span>
			}
		>
			<div className="gm-editor-top">
				<Link href={GM.games} className="my-back">
					<Icon name="arrow-left" /> بازی‌های من
				</Link>
				{server.category === "personal" ? (
					<a className="bd-text-btn" href={`${GM.game(server.id)}?step=personalize`}>
						<Icon name="list" /> حالت قدم‌به‌قدم
					</a>
				) : null}
				<span className={`gm-save gm-save-${save.state}`} role="status">
					{saveText}
				</span>
			</div>
			{locked && server.status !== "archived" ? (
				<Notice tone="info">
					این بازی در بررسی بردینو است و تا پایان بررسی ویرایش نمی‌شود.
					{server.latest_version?.auto_approve_at && new Date(server.latest_version.auto_approve_at).getTime() > Date.now()
						? " اگر نکته‌ای نباشد، چند لحظهٔ دیگر خودکار تأیید می‌شود."
						: ""}
				</Notice>
			) : null}
			{live && !locked ? (
				<Notice tone="info">
					این بازی منتشر شده است. تغییرها یک نسخهٔ تازه می‌سازند که بعد از تأیید
					بردینو جای نسخهٔ فعلی را می‌گیرد.
				</Notice>
			) : null}
			{live && server.days_left != null && server.days_left <= 7 ? (
				<Notice tone="warn">
					{server.days_left === 0 ? "این بازی امروز تمام می‌شود." : `این بازی ${fa(server.days_left)} روز دیگر تمام می‌شود.`} برای تمدید، تاریخ یا مدت را عوض کن و نسخهٔ تازه بفرست
					(بعد از تأیید بردینو).
				</Notice>
			) : null}
			{server.status === "expired" ? (
				<Notice tone="info">
					این بازی به پایان رسیده
					{server.grace_ends_at && new Date(server.grace_ends_at) > new Date() ? ` (کسانی که شروع کرده‌اند تا ${dateTimeText(server.grace_ends_at)} وقت دارند تمامش کنند)` : ""}. سابقه
					و آمارش می‌ماند. برای تمدید یا دورهٔ تازه، تغییر بده و دوباره بفرست.
				</Notice>
			) : null}
			<nav className="gm-tabs" aria-label="مراحل ساخت بازی">
				{(fm ? FM_TABS : TABS).filter(
					([k]) =>
						(k !== "stats" || live || server.status === "archived" || server.status === "expired") &&
						// (a private game's players' answers: its creator only, 2026-12-05)
						(k !== "answers" || d.access === "private"),
				).map(([k, label]) => (
					<button
						key={k}
						type="button"
						aria-current={tab === k ? "step" : undefined}
						onClick={() => setTab(k)}
					>
						{label}
					</button>
				))}
			</nav>

			{tab === "answers" && d.access === "private" ? <Responses gameId={server.id} /> : null}

			{tab === "meeting" && fm && d.first_meeting ? (
				<FirstMeetingEditor
					choices={d.first_meeting}
					title={d.title}
					locked={locked}
					problems={shownProblems}
					onChange={(first_meeting) => set({ first_meeting })}
					onTitle={(title) => set({ title })}
					onNext={() => setTab("publish")}
				/>
			) : null}

			{tab === "info" ? (
				<Panel title="اطلاعات بازی">
					<p className="bd-muted">
						نوع: {CATEGORY_LABEL[server.category]}
						{server.category === "personal" ? " · فقط با لینک دعوت" : ""}
					</p>
					<Field label="عنوان">
						<input
							value={d.title}
							maxLength={120}
							disabled={locked}
							onChange={(e) => set({ title: e.target.value })}
						/>
					</Field>
					<Field label="توضیح کوتاه">
						<input
							value={d.summary}
							maxLength={200}
							disabled={locked}
							onChange={(e) => set({ summary: e.target.value })}
						/>
					</Field>
					<Field
						label="داستان شروع"
						hint="متنی که بازیکن قبل از اولین مرحله می‌خواند."
					>
						<textarea
							rows={4}
							maxLength={3000}
							value={d.story}
							disabled={locked}
							onChange={(e) => set({ story: e.target.value })}
						/>
					</Field>
					<div className="gm-row-2">
						<Field label="محدوده" hint="مثلاً «محلهٔ تجریش»">
							<input
								value={d.area}
								maxLength={120}
								disabled={locked}
								onChange={(e) => set({ area: e.target.value })}
							/>
						</Field>
						<Field label="زمان تقریبی (دقیقه)">
							<NumberInput
								min={1}
								max={1440}
								value={d.duration_minutes}
								disabled={locked}
								onValue={(n) => set({ duration_minutes: n })}
							/>
						</Field>
					</div>
					<Field
						label="ارائه‌دهنده"
						hint="نام کسب‌وکار یا سازنده که به بازیکنان نشان داده می‌شود."
					>
						<input
							value={d.presenter}
							maxLength={120}
							disabled={locked}
							onChange={(e) => set({ presenter: e.target.value })}
						/>
					</Field>
					<Field label="تصویر بازی">
						<ImagePick
							value={d.cover}
							disabled={locked}
							onChange={(cover) => set({ cover })}
						/>
					</Field>
					<button
						type="button"
						className="bd-action"
						onClick={() => setTab("stages")}
					>
						بعدی: مرحله‌ها <Icon name="arrow-left" />
					</button>
				</Panel>
			) : null}

			{tab === "stages" ? (
				<>
					<ol className="gm-stage-list">
						{d.stages.map((s, i) => (
							<StageCard
								key={s.id}
								stage={s}
								index={i}
								count={d.stages.length}
								open={open === s.id}
								disabled={locked}
								problems={stageProblems[i] ?? []}
								onToggle={() => setOpen(open === s.id ? null : s.id)}
								onChange={(patch) => setStage(i, patch)}
								onMove={(to) => {
									const stages = [...d.stages];
									const [moved] = stages.splice(i, 1);
									stages.splice(to, 0, moved);
									update({ ...d, stages });
								}}
								onCopy={() => {
									const copy = {
										...s,
										id: `s${Date.now().toString(36)}`,
										title: `${s.title} (کپی)`.slice(0, 120),
									};
									const stages = [...d.stages];
									stages.splice(i + 1, 0, copy);
									update({ ...d, stages });
								}}
								onDelete={() => {
									if (
										window.confirm(
											`«${s.title || STAGE_LABEL[s.type]}» حذف شود؟`,
										)
									)
										update({
											...d,
											stages: d.stages.filter((_, j) => j !== i),
										});
								}}
							/>
						))}
					</ol>
					{d.stages.length < 20 && !locked ? (
						<Panel title="افزودن مرحله">
							<div className="gm-add-grid">
								{STAGE_TYPES.map((t) => (
									<button
										key={t}
										type="button"
										className="gm-add"
										onClick={() => {
											const s = newStage(t, d.stages.length + 1);
											update({ ...d, stages: [...d.stages, s] });
											setOpen(s.id);
										}}
									>
										<Icon name={STAGE_ICON[t] as IconName} />
										<b>{STAGE_LABEL[t]}</b>
										<small>{STAGE_HELP[t]}</small>
									</button>
								))}
							</div>
						</Panel>
					) : null}
					<button
						type="button"
						className="bd-action"
						onClick={() => setTab("board")}
					>
						بعدی: رقابت و جدول <Icon name="arrow-left" />
					</button>
				</>
			) : null}

			{tab === "board" ? (
				<Panel title="رقابت و جدول رده‌بندی">
					{boardBody}
					<button
						type="button"
						className="bd-action"
						onClick={() => setTab("audience")}
					>
						بعدی: مخاطب و زمان <Icon name="arrow-left" />
					</button>
				</Panel>
			) : null}

			{tab === "audience" ? (
				<Panel title="مخاطب و زمان">
					{audienceBody}
					{scheduleBody}
					<button
						type="button"
						className="bd-action"
						onClick={() => setTab("rewards")}
					>
						بعدی: جایزه و بودجه <Icon name="arrow-left" />
					</button>
				</Panel>
			) : null}

			{tab === "rewards" ? (
				<Panel title="جایزه و بودجه">
					{rewardsTop}
					{completionField}
					{rewardsBottom}
					<button
						type="button"
						className="bd-action"
						onClick={() => setTab("preview")}
					>
						بعدی: امتحان بازی <Icon name="arrow-left" />
					</button>
				</Panel>
			) : null}

			{tab === "preview" ? (
				<Panel title="امتحان بازی">
					<PreviewRunner game={{ ...server, draft: d }} />
				</Panel>
			) : null}

			{tab === "publish" ? (
				<Panel title="ارسال و انتشار">
					{v ? (
						<div className="gm-version">
							<p>
								آخرین نسخه: <b>{fa(v.number)}</b> ·{" "}
								{STATUS_LABEL[
									(v.status === "superseded"
										? "archived"
										: v.status) as keyof typeof STATUS_LABEL
								] ?? v.status}
							</p>
							{v.review_note ? (
								<Notice tone={v.status === "approved" ? "ok" : "warn"}>
									پیام بردینو: {v.review_note}
								</Notice>
							) : null}
						</div>
					) : null}
					{Object.keys(shownProblems).length && !locked ? (
						<ProblemList
							problems={shownProblems}
							d={d}
							go={(t, stageId) => {
								setTab(t);
								if (stageId) {
									setOpen(stageId);
									window.setTimeout(() => document.getElementById(`gm-stage-${stageId}`)?.scrollIntoView({ block: "start", behavior: "smooth" }), 150);
								} else {
									window.scrollTo({ top: 0, behavior: "smooth" });
								}
							}}
						/>
					) : null}
					{!locked &&
					server.status !== "archived" &&
					(v?.status !== "approved" || editedAfterApproval) ? (
						<button
							type="button"
							className="bd-action"
							disabled={!!action.busy || !!Object.keys(shownProblems).length}
							onClick={() => void act("submit")}
						>
							<Icon name="shield-check" />{" "}
							{editedAfterApproval
								? "فرستادن تغییرات برای بررسی"
								: live
									? "فرستادن نسخهٔ تازه برای بررسی"
									: "فرستادن برای بررسی بردینو"}
						</button>
					) : null}
					{publishBlock}
					<ShareBox info={share.data?.result} title={d.title} gameId={server.id} copyLabel={fm ? "لینک بازی رو کپی کن" : "کپی لینک"} />
					{live ? (
						<LiveTools
							game={server}
							busy={action.busy}
							onAct={(a) => void act(a)}
						/>
					) : null}
					{action.message ? (
						<Notice tone={action.ok ? "ok" : "warn"}>{action.message}</Notice>
					) : null}
					{secondaryActions}
				</Panel>
			) : null}

			{tab === "stats" ? <Stats id={id} /> : null}
		</CreatorShell>
	);
}

/** The game's link and its QR, to send or print: a private game's invite link is there from the
 * first draft (it opens the game once published); a public game's page once it is published. */
function ShareBox({ info, title, copyLabel, gameId }: { info: ShareInfo | undefined; title: string; copyLabel?: string; gameId: string }) {
	const [shared, setShared] = useState<string | null>(null);
	const [sms, setSms] = useState(false);
	if (!info?.url) return null;
	const invite = info.kind === "invite";
	const name = invite ? "لینک دعوت" : "لینک بازی";
	const canShare = typeof navigator !== "undefined" && typeof navigator.share === "function";
	const send = async () => {
		try {
			await navigator.share({ title: title || "بازی بردینو", text: invite ? "به بازی من در بردینو دعوتی:" : title, url: info.url });
		} catch (e) {
			if ((e as Error)?.name !== "AbortError") setShared("فرستادن نشد؛ لینک را کپی کن.");
		}
	};
	return (
		<div className="gm-share">
			<b>
				<Icon name={invite ? "lock-keyhole" : "share"} /> {name} و QR آن
			</b>
			<small className="bd-muted">
				{invite
					? info.active
						? "فقط کسانی که این لینک یا QR را دارند وارد بازی می‌شوند. با نسخه‌های بعدی هم همین می‌ماند."
						: "این دعوت ثابت است و از همین حالا می‌توانی بفرستی یا چاپ کنی؛ بعد از فعال شدن بازی قابل بازی می‌شود (همین لینک و همین QR)."
					: info.active
						? "هر کسی با این لینک یا QR مستقیم به صفحهٔ بازی می‌رسد."
						: "بازی الان باز نیست؛ این لینک وقتی بازی باز است کار می‌کند."}
			</small>
			<div className="gm-invite">
				<code dir="ltr">{info.url}</code>
				<CopyButton text={info.url} label={copyLabel ?? `کپی ${name}`} visible={!!copyLabel} />
				{invite && info.active ? (
					// (2026-12-05) the invitation by SMS from Bordino's line: the code-entry address and the code
					<button type="button" className="bd-secondary gm-sms-toggle" aria-expanded={sms} onClick={() => setSms((v) => !v)}>
						<Icon name="message-circle" /> ارسال پیامکی با بردینو
					</button>
				) : null}
				{canShare ? (
					<button type="button" className="bd-secondary" onClick={() => void send()}>
						<Icon name="share-2" /> فرستادن
					</button>
				) : null}
			</div>
			{sms ? <SmsInviteForm gameId={gameId} /> : null}
			{info.svg ? (
				<figure className="gm-qr gm-share-qr">
					<span dangerouslySetInnerHTML={{ __html: info.svg }} />
					<figcaption>{title || "بازی بردینو"}</figcaption>
					<a
						className="bd-text-btn"
						download={invite ? "invite-qr.svg" : "game-qr.svg"}
						href={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(info.svg)}`}
					>
						<Icon name="download" /> دانلود QR
					</a>
				</figure>
			) : null}
			{shared ? <Notice>{shared}</Notice> : null}
		</div>
	);
}

/** A live game: where players see it, its invite link and QR codes, pause / resume. */
function LiveTools({
	game,
	busy,
	onAct,
}: {
	game: GameFull;
	busy: GameAction | null;
	onAct: (a: GameAction) => void;
}) {
	const qr = useQrCodes(game.id);
	const codes = qr.data?.result?.qr ?? [];
	return (
		<div className="gm-live">
			<p>
				{game.status === "paused"
					? "متوقف است."
					: game.status === "scheduled"
						? "منتشر شده و از زمان شروع باز می‌شود."
						: "برای بازیکنان باز است."}
				{game.expires_at ? ` تا ${dateTimeText(game.expires_at)}.` : " بدون پایان خودکار."}
				{game.budget
					? ` بودجه: ${fa(game.budget.spent)} پرداخت‌شده از ${fa(game.budget.reserved)}.`
					: ""}
			</p>
			<div className="bd-actions">
				{game.mystery_id ? (
					<Link className="bd-secondary" href={R.mystery(game.mystery_id)}>
						<Icon name="eye" /> دیدن مثل بازیکن
					</Link>
				) : null}
				{game.status === "paused" ? (
					<button
						type="button"
						className="bd-action"
						disabled={!!busy || game.paused_by_admin}
						onClick={() => onAct("resume")}
					>
						<Icon name="play" /> ادامهٔ بازی
					</button>
				) : (
					<button
						type="button"
						className="bd-secondary"
						disabled={!!busy}
						onClick={() => onAct("pause")}
					>
						<Icon name="pause" /> توقف موقت
					</button>
				)}
			</div>
			{game.paused_by_admin ? (
				<Notice>بردینو این بازی را متوقف کرده است.</Notice>
			) : null}
			{codes.length ? (
				<div className="gm-qr-list">
					<b>QR محل‌ها (چاپ کن و در محل بگذار)</b>
					{codes.map((c) =>
						c.venue_url ? (
							<div key={c.order} className="gm-venue">
								<b>
									مرحلهٔ {fa(c.order)} · {c.place}: نمایشگر محل
								</b>
								<small className="bd-muted">
									این لینک را روی تبلت یا تلویزیون محل باز کن (تمام‌صفحه). به
									کسی جز مسئول محل نده.
								</small>
								<code dir="ltr">{c.venue_url}</code>
								<CopyButton text={c.venue_url} label="کپی لینک نمایشگر" />
							</div>
						) : (
							<figure key={c.order} className="gm-qr">
								<span dangerouslySetInnerHTML={{ __html: c.svg }} />
								<figcaption>
									مرحلهٔ {fa(c.order)} · {c.place}
								</figcaption>
								<a
									className="bd-text-btn"
									download={`qr-${c.order}.svg`}
									href={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(c.svg)}`}
								>
									دانلود
								</a>
							</figure>
						),
					)}
				</div>
			) : null}
		</div>
	);
}
