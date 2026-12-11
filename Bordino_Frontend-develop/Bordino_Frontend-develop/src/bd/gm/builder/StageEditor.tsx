"use client";

import { useState } from "react";

import Icon from "../../Icon";
import { fa } from "../../format";
import { Notice } from "../../ui";
import NumberInput from "../NumberInput";
import { STAGE_LABEL, type Stage, type StageType } from "../api";
import { Field, ImagePick, PointField, lines } from "../fields";
import { MORE_TYPES, QUICK_TYPES, TYPE_HELP, fieldId } from "./flow";

/** One stage of a personal game, edited (2026-12-11): what the player reads (its text), what is asked
 * (its question) and what is accepted (its answer) stay separate fields; places, codes, coins and a time
 * limit only where the stage has them. Nothing the form does not show is ever cleared. */
export default function StageEditor({
	stage,
	index,
	disabled,
	problems,
	onChange,
}: {
	stage: Stage;
	index: number;
	disabled: boolean;
	/** The server's problems of this stage: {field: message} ("answers", "place.name"…). */
	problems: Record<string, string>;
	onChange: (patch: Partial<Stage>) => void;
}) {
	const t = stage.type;
	const id = (field: string) => fieldId(`stages.${index}.${field}`);
	const asked = t === "question" || t === "puzzle" || t === "choice" || t === "reveal";
	const atPlace = t === "qr" || t === "location" || t === "staff" || stage.check_location;
	const [more, setMore] = useState(!!(stage.points || stage.time_limit_s || stage.check_location));
	const textLabel = t === "media" ? "پیام" : t === "reward" ? "متن هدیه" : atPlace ? "سرنخ رسیدن به محل" : "متن یا سرنخ";
	return (
		<div className="gmb-stage-editor">
			<Field label="نوع مرحله" hint={TYPE_HELP[t]}>
				<select
					id={id("type")}
					value={t}
					disabled={disabled || t === "reveal"}
					onChange={(e) => {
						const type = e.target.value as StageType;
						onChange(type === "choice" && stage.options.length < 2 ? { type, options: [...stage.options, "", ""].slice(0, Math.max(2, stage.options.length)) } : { type });
					}}
				>
					{[...QUICK_TYPES, ...MORE_TYPES, ...(t === "reveal" ? (["reveal"] as StageType[]) : [])].map((x) => (
						<option key={x} value={x}>
							{STAGE_LABEL[x]}
						</option>
					))}
				</select>
			</Field>
			<Field label={textLabel} problem={problems.text} hint={atPlace ? "نام محل را اینجا ننویس؛ بعد از رسیدن نشانش می‌دهیم." : undefined}>
				<textarea id={id("text")} rows={3} maxLength={2000} value={stage.text} disabled={disabled} aria-invalid={!!problems.text} onChange={(e) => onChange({ text: e.target.value })} />
			</Field>
			<Field label="عنوان کوتاه (اختیاری)" problem={problems.title} hint="بالای همین مرحله دیده می‌شود.">
				<input id={id("title")} value={stage.title} maxLength={120} disabled={disabled} onChange={(e) => onChange({ title: e.target.value })} />
			</Field>
			{asked ? (
				<Field label="سؤال" problem={problems.question}>
					<input id={id("question")} value={stage.question} maxLength={200} disabled={disabled} aria-invalid={!!problems.question} onChange={(e) => onChange({ question: e.target.value })} />
				</Field>
			) : null}
			{t === "question" || t === "puzzle" ? (
				<>
					<Field label="جواب درست" problem={problems.answers} hint="هر شکل درست را در یک خط بنویس (مثلاً «کافه نادری» و «نادری»). فاصله و ی/ک فرقی نمی‌کند.">
						<textarea id={id("answers")} rows={2} value={stage.answers.join("\n")} disabled={disabled} aria-invalid={!!problems.answers} onChange={(e) => onChange({ answers: lines(e.target.value) })} />
					</Field>
					<Field label="نوع جواب">
						<select id={id("answer_type")} value={stage.answer_type} disabled={disabled} onChange={(e) => onChange({ answer_type: e.target.value as "text" | "number" })}>
							<option value="text">متن</option>
							<option value="number">عدد (صفحه‌کلید عددی)</option>
						</select>
					</Field>
				</>
			) : null}
			{t === "choice" ? <ChoiceOptions stage={stage} index={index} disabled={disabled} problems={problems} onChange={onChange} /> : null}
			{t === "reveal" ? (
				<Notice tone="info">گزینه‌ها و جواب‌های این مرحله در «ویرایشگر کامل» تغییر می‌کنند.</Notice>
			) : null}
			{t === "staff" ? (
				<Field label="کد کارکنان" problem={problems.staff_code} hint="کدی که کارکنان محل به کسی که رسیده می‌گویند.">
					<input id={id("staff_code")} value={stage.staff_code} maxLength={40} disabled={disabled} onChange={(e) => onChange({ staff_code: e.target.value })} />
				</Field>
			) : null}
			{t === "qr" ? (
				<label className="gm-check">
					<input type="checkbox" checked={!!stage.qr_rotating} disabled={disabled} onChange={(e) => onChange({ qr_rotating: e.target.checked })} /> QR متغیر روی نمایشگر محل (هر ۳۰ ثانیه عوض می‌شود)
				</label>
			) : null}
			{t === "location" || stage.check_location ? (
				<div id={id("lat")} tabIndex={-1}>
					{problems.lat || problems.lng ? <Notice>{problems.lat || problems.lng}</Notice> : null}
					<PointField stage={stage} disabled={disabled} set={onChange} />
				</div>
			) : null}
			{atPlace ? (
				<fieldset className="gm-place">
					<legend>محل (بعد از رسیدن نشان داده می‌شود)</legend>
					<Field label="نام محل" problem={problems["place.name"]}>
						<input id={id("place.name")} value={stage.place.name} maxLength={120} disabled={disabled} onChange={(e) => onChange({ place: { ...stage.place, name: e.target.value } })} />
					</Field>
					<Field label="نشانی" problem={problems["place.address"]}>
						<input id={id("place.address")} value={stage.place.address} maxLength={250} disabled={disabled} onChange={(e) => onChange({ place: { ...stage.place, address: e.target.value } })} />
					</Field>
				</fieldset>
			) : null}
			{t === "reward" ? (
				<Field label="کد یا پیام هدیه" problem={problems.coupon} hint="بعد از این مرحله نشان داده می‌شود؛ مثلاً «هدیه‌ات زیر بالش است».">
					<input id={id("coupon")} value={stage.coupon} maxLength={120} disabled={disabled} onChange={(e) => onChange({ coupon: e.target.value })} />
				</Field>
			) : null}
			{t !== "media" && t !== "reward" && t !== "reveal" ? (
				<Field
					label="راهنمایی‌ها (اختیاری)"
					problem={problems.hints}
					hint="هر خط یک راهنمایی، از کم به زیاد. اگر کسی گیر کرد، یکی‌یکی بازشان می‌کند."
				>
					<textarea id={id("hints")} rows={2} value={stage.hints.join("\n")} disabled={disabled} onChange={(e) => onChange({ hints: lines(e.target.value).slice(0, 6) })} />
				</Field>
			) : null}
			<div className="gmb-image-field">
				<span className="gmb-label">عکس (اختیاری)</span>
				<ImagePick value={stage.image} disabled={disabled} onChange={(image) => onChange({ image })} />
			</div>
			<button type="button" className="bd-text-btn gmb-more" aria-expanded={more} aria-controls={`gmb-more-${stage.id}`} onClick={() => setMore(!more)}>
				<Icon name="sliders-horizontal" /> تنظیمات بیشتر این مرحله
				{!more && (stage.points || stage.time_limit_s) ? ` (${[stage.points ? `${fa(stage.points)} سکه` : "", stage.time_limit_s ? `مهلت ${fa(stage.time_limit_s)} ثانیه` : ""].filter(Boolean).join("، ")})` : ""}
				<Icon name="chevron-down" />
			</button>
			{more ? (
				<div id={`gmb-more-${stage.id}`} className="gmb-more-body">
					<div className="gm-row-2">
						<Field label="سکهٔ این مرحله" hint="برای یک هدیه معمولاً صفر.">
							<NumberInput min={0} max={500} fallback={0} value={stage.points} disabled={disabled} onValue={(n) => onChange({ points: n ?? 0 })} />
						</Field>
						<Field label="مهلت (ثانیه، اختیاری)" hint="بعد از مهلت، سکه‌ای ندارد.">
							<NumberInput min={10} max={86400} value={stage.time_limit_s} disabled={disabled} onValue={(n) => onChange({ time_limit_s: n })} />
						</Field>
					</div>
					{t === "question" || t === "puzzle" || t === "choice" || t === "staff" || t === "media" ? (
						<label className="gm-check">
							<input type="checkbox" checked={stage.check_location} disabled={disabled} onChange={(e) => onChange({ check_location: e.target.checked })} /> بازیکن باید در یک محل باشد (موقعیت گوشی سنجیده شود)
						</label>
					) : null}
				</div>
			) : null}
		</div>
	);
}

function ChoiceOptions({
	stage,
	index,
	disabled,
	problems,
	onChange,
}: {
	stage: Stage;
	index: number;
	disabled: boolean;
	problems: Record<string, string>;
	onChange: (patch: Partial<Stage>) => void;
}) {
	const problem = problems.options || problems.answers;
	return (
		<fieldset className="gm-options" id={fieldId(`stages.${index}.options`)} tabIndex={-1} aria-invalid={!!problem} data-problem={problem ? true : undefined}>
			<legend>گزینه‌ها (گزینهٔ درست را علامت بزن)</legend>
			<span id={fieldId(`stages.${index}.answers`)} tabIndex={-1} />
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
						aria-label={`متن گزینهٔ ${fa(i + 1)}`}
						placeholder={`گزینهٔ ${fa(i + 1)}`}
						onChange={(e) => {
							const options = [...stage.options];
							const was = options[i];
							options[i] = e.target.value;
							onChange({ options, answers: stage.answers[0] === was ? [e.target.value] : stage.answers });
						}}
					/>
					<button
						type="button"
						className="bd-text-btn"
						aria-label={`حذف گزینهٔ ${fa(i + 1)}`}
						disabled={disabled || stage.options.length <= 2}
						onClick={() => onChange({ options: stage.options.filter((_, j) => j !== i), answers: stage.answers[0] === o ? [] : stage.answers })}
					>
						<Icon name="x" />
					</button>
				</div>
			))}
			{stage.options.length < 8 ? (
				<button type="button" className="bd-text-btn" disabled={disabled} onClick={() => onChange({ options: [...stage.options, ""] })}>
					<Icon name="plus" /> گزینهٔ دیگر
				</button>
			) : null}
			{problem ? (
				<small className="gm-field-problem" role="alert">
					<Icon name="circle-alert" /> {problem}
				</small>
			) : null}
		</fieldset>
	);
}
