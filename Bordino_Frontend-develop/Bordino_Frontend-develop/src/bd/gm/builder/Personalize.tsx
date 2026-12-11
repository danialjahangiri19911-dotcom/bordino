"use client";

import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";

import Icon, { type IconName } from "../../Icon";
import { useBackHandler } from "../../back";
import { fa } from "../../format";
import { Notice } from "../../ui";
import { type Definition, STAGE_ICON, STAGE_LABEL, type Stage, type StageType, newStage } from "../api";
import { Field } from "../fields";
import Preview, { type PreviewFocus } from "./Preview";
import StageEditor from "./StageEditor";
import { MORE_TYPES, QUICK_TYPES, type Section, TEMPLATE_KIND, TYPE_HELP, fieldId, personalStage, stageLine } from "./flow";

export interface ExtraSection {
	key: Section;
	title: string;
	/** One line of what is set now («بدون جدول», «۳۰ روز بعد از فعال شدن»…). */
	summary: string;
	body: ReactNode;
}

/** Step 2 of a personal game (2026-12-11): the story, the stages in order and the ending, as the player
 * meets them; the rarer settings folded below with what they are set to. A preview follows the part
 * being edited (beside it on a wide screen, behind a button on a phone). */
export default function Personalize({
	template = null,
	d,
	update,
	locked,
	problems,
	open,
	setOpen,
	openSection,
	setOpenSection,
	sections,
	skipReason,
	onTestStage,
	onNext,
	saveLine,
}: {
	/** The template the game was made from ("" = from scratch). */
	template?: string | null;
	d: Definition;
	update: (next: Definition) => void;
	locked: boolean;
	problems: Record<string, string>;
	open: string | null;
	setOpen: (id: string | null) => void;
	openSection: Section | null;
	setOpenSection: (s: Section | null) => void;
	sections: ExtraSection[];
	/** Why skipping after a hint cannot be offered now ("" = it can). */
	skipReason: string;
	onTestStage: (id: string) => void;
	onNext: () => void;
	saveLine: ReactNode;
}) {
	const set = (patch: Partial<Definition>) => update({ ...d, ...patch });
	const [focus, setFocus] = useState<PreviewFocus>({ kind: "start" });
	const [sheet, setSheet] = useState(false);
	const [more, setMore] = useState(false);
	const [confirming, setConfirming] = useState<string | null>(null);
	const announce = useRef<HTMLParagraphElement>(null);
	const say = (text: string) => {
		if (announce.current) announce.current.textContent = text;
	};
	useEffect(() => {
		if (open) setFocus({ kind: "stage", id: open });
	}, [open]);

	// The server's problems of each stage, by its field ({index: {field: message}}).
	const byStage = useMemo(() => {
		const out: Record<number, Record<string, string>> = {};
		for (const [k, v] of Object.entries(problems)) {
			const m = k.match(/^stages\.(\d+)\.(.+)$/);
			if (m) (out[Number(m[1])] ??= {})[m[2]] = v;
		}
		return out;
	}, [problems]);

	const setStage = (i: number, patch: Partial<Stage>) => update({ ...d, stages: d.stages.map((s, j) => (j === i ? { ...s, ...patch } : s)) });
	const move = (i: number, to: number) => {
		const stages = [...d.stages];
		const [moved] = stages.splice(i, 1);
		stages.splice(to, 0, moved);
		update({ ...d, stages });
		say(`مرحله به جای ${fa(to + 1)} رفت.`);
		window.setTimeout(() => document.getElementById(`gmb-${to < i ? "up" : "down"}-${moved.id}`)?.focus(), 30);
	};
	const copy = (i: number) => {
		const s = d.stages[i];
		const dup: Stage = { ...s, id: `s${Date.now().toString(36)}${i}`, title: s.title ? `${s.title} (کپی)`.slice(0, 120) : "" };
		const stages = [...d.stages];
		stages.splice(i + 1, 0, dup);
		update({ ...d, stages });
		setOpen(dup.id);
		say(`یک کپی از مرحلهٔ ${fa(i + 1)} ساخته شد.`);
	};
	const remove = (i: number) => {
		update({ ...d, stages: d.stages.filter((_, j) => j !== i) });
		setConfirming(null);
		say(`مرحلهٔ ${fa(i + 1)} حذف شد.`);
		window.setTimeout(() => document.getElementById("gmb-add")?.focus(), 30);
	};
	const add = (type: StageType) => {
		const s = personalStage(newStage(type, d.stages.length + 1));
		update({ ...d, stages: [...d.stages, s] });
		setOpen(s.id);
		say(`مرحلهٔ ${fa(d.stages.length + 1)} (${STAGE_LABEL[type]}) اضافه شد.`);
		window.setTimeout(() => document.getElementById(fieldId(`stages.${d.stages.length}.text`))?.focus(), 60);
	};
	// (an interactive gift, or a game made from scratch: a puzzle challenge keeps its solving rules)
	const skippable = TEMPLATE_KIND[template ?? ""] !== "puzzle" && d.stages.some((s) => s.type === "question" || s.type === "choice");

	const preview = <Preview d={d} focus={focus} />;
	return (
		<div className="gmb-personalize">
			<div className="gmb-edit">
				<section className="bd-panel gmb-part" aria-labelledby="gmb-start-h" onFocus={() => setFocus({ kind: "start" })}>
					<h2 id="gmb-start-h">
						<Icon name="book-open" /> شروع داستان
					</h2>
					<Field label="عنوان" problem={problems.title}>
						<input id={fieldId("title")} value={d.title} maxLength={120} disabled={locked} aria-invalid={!!problems.title} onChange={(e) => set({ title: e.target.value })} />
					</Field>
					<Field label="از طرف" hint="اسمی که دوستت در دعوت می‌بیند؛ مثلاً «سارا». اگر خالی بماند، اسم حسابت نشان داده می‌شود.">
						<input id={fieldId("presenter")} value={d.presenter} maxLength={120} disabled={locked} onChange={(e) => set({ presenter: e.target.value })} />
					</Field>
					<Field label="متن شروع" problem={problems.story} hint="اولین چیزی که بعد از باز کردن لینک می‌خواند؛ اسم او و دلیل این چالش را بنویس.">
						<textarea id={fieldId("story")} rows={4} maxLength={3000} value={d.story} disabled={locked} aria-invalid={!!problems.story} onChange={(e) => set({ story: e.target.value })} />
					</Field>
					<Field label="یک خط برای دعوت (اختیاری)" problem={problems.summary} hint="قبل از شروع، زیر عنوان دیده می‌شود.">
						<input id={fieldId("summary")} value={d.summary} maxLength={200} disabled={locked} onChange={(e) => set({ summary: e.target.value })} />
					</Field>
				</section>

				<section className="bd-panel gmb-part" aria-labelledby="gmb-stages-h">
					<h2 id="gmb-stages-h" tabIndex={-1}>
						<Icon name="list" /> مرحله‌ها <small>{fa(d.stages.length)} مرحله</small>
					</h2>
					<span id={fieldId("stages")} tabIndex={-1} />
					{problems.stages ? <Notice>{problems.stages}</Notice> : null}
					{problems.images ? <Notice>{problems.images}</Notice> : null}
					<ol className="gmb-stage-list">
						{d.stages.map((s, i) => {
							const own = byStage[i] ?? {};
							const n = Object.keys(own).length;
							const isOpen = open === s.id;
							const name = s.title || STAGE_LABEL[s.type];
							return (
								<li key={s.id} id={`gm-stage-${s.id}`} className={`gmb-stage${isOpen ? " gmb-stage-open" : ""}`} data-problem={n ? true : undefined} onFocus={() => setFocus({ kind: "stage", id: s.id })}>
									<div className="gmb-stage-head">
										<button type="button" className="gmb-stage-toggle" aria-expanded={isOpen} aria-controls={`gmb-stage-body-${s.id}`} onClick={() => setOpen(isOpen ? null : s.id)}>
											<span className="gmb-stage-num" aria-hidden="true">
												{fa(i + 1)}
											</span>
											<Icon name={STAGE_ICON[s.type] as IconName} />
											<span className="gmb-stage-copy">
												<b>
													<span className="gmb-sr">مرحلهٔ {fa(i + 1)}: </span>
													{name}
												</b>
												<small>{stageLine(s) || STAGE_LABEL[s.type]}</small>
											</span>
											{n ? (
												<span className="bd-tag gmb-need">
													<Icon name="circle-alert" /> {fa(n)} مورد
												</span>
											) : null}
											<Icon name="chevron-down" />
										</button>
									</div>
									{isOpen ? (
										<div id={`gmb-stage-body-${s.id}`} className="gmb-stage-body">
											<StageEditor stage={s} index={i} disabled={locked} problems={own} onChange={(patch) => setStage(i, patch)} />
											<div className="gmb-stage-tools" role="group" aria-label={`ابزار مرحلهٔ ${fa(i + 1)}`}>
												<button type="button" className="bd-secondary" onClick={() => onTestStage(s.id)}>
													<Icon name="play" /> امتحان همین مرحله
												</button>
												<button id={`gmb-up-${s.id}`} type="button" className="bd-text-btn" disabled={locked || i === 0} onClick={() => move(i, i - 1)}>
													↑ بالاتر
												</button>
												<button id={`gmb-down-${s.id}`} type="button" className="bd-text-btn" disabled={locked || i === d.stages.length - 1} onClick={() => move(i, i + 1)}>
													↓ پایین‌تر
												</button>
												<button type="button" className="bd-text-btn" disabled={locked || d.stages.length >= 20} onClick={() => copy(i)}>
													<Icon name="copy" /> کپی
												</button>
												{confirming === s.id ? (
													<span className="gmb-confirm" role="group" aria-label="حذف مرحله">
														<span>مرحلهٔ {fa(i + 1)} حذف شود؟</span>
														<button type="button" className="bd-action gmb-danger" onClick={() => remove(i)}>
															حذف
														</button>
														<button type="button" className="bd-secondary" autoFocus onClick={() => setConfirming(null)}>
															نه
														</button>
													</span>
												) : (
													<button type="button" className="bd-text-btn gmb-danger-text" disabled={locked} onClick={() => setConfirming(s.id)}>
														<Icon name="trash-2" /> حذف
													</button>
												)}
											</div>
										</div>
									) : null}
								</li>
							);
						})}
					</ol>
					{d.stages.length < 20 && !locked ? (
						<div className="gmb-add" role="group" aria-labelledby="gmb-add-h">
							<h3 id="gmb-add-h">افزودن مرحله</h3>
							<div className="gmb-add-grid">
								{QUICK_TYPES.map((t, i) => (
									<button key={t} id={i === 0 ? "gmb-add" : undefined} type="button" className="bd-step gmb-add-btn" onClick={() => add(t)}>
										<Icon name={STAGE_ICON[t] as IconName} />
										<b>{STAGE_LABEL[t]}</b>
										<small>{TYPE_HELP[t]}</small>
									</button>
								))}
							</div>
							<button type="button" className="bd-text-btn gmb-more" aria-expanded={more} aria-controls="gmb-more-types" onClick={() => setMore(!more)}>
								انواع دیگر مرحله <small>(معما، QR محل، موقعیت گوشی، کد کارکنان، هدیه یا کد تخفیف)</small> <Icon name="chevron-down" />
							</button>
							{more ? (
								<div id="gmb-more-types" className="gmb-add-grid gmb-add-more">
									{MORE_TYPES.map((t) => (
										<button key={t} type="button" className="bd-step gmb-add-btn" onClick={() => add(t)}>
											<Icon name={STAGE_ICON[t] as IconName} />
											<b>{STAGE_LABEL[t]}</b>
											<small>{TYPE_HELP[t]}</small>
										</button>
									))}
								</div>
							) : null}
						</div>
					) : null}
					{skippable ? (
						<div className="gmb-switch-row">
							<label className="gm-check" htmlFor={fieldId("skip_after_hint")}>
								<input
									id={fieldId("skip_after_hint")}
									type="checkbox"
									checked={!!d.skip_after_hint}
									disabled={locked || (!!skipReason && !d.skip_after_hint)}
									aria-describedby="gmb-skip-help"
									onChange={(e) => set({ skip_after_hint: e.target.checked })}
								/>{" "}
								اگر جایی گیر کرد، بعد از دیدن راهنما بتواند از سؤال رد شود
							</label>
							<small id="gmb-skip-help" className="bd-muted">
								{skipReason || "فقط سؤال و چندگزینه‌ای؛ معماها همیشه باید حل شوند. رد شدن سکه‌ای نمی‌دهد."}
							</small>
							{problems.skip_after_hint ? (
								<small className="gm-field-problem" role="alert">
									<Icon name="circle-alert" /> {problems.skip_after_hint}
								</small>
							) : null}
						</div>
					) : null}
				</section>

				<section className="bd-panel gmb-part" aria-labelledby="gmb-end-h" onFocus={() => setFocus({ kind: "end" })}>
					<h2 id="gmb-end-h">
						<Icon name="party-popper" /> پیام پایانی
					</h2>
					<Field
						label="آخر بازی چه ببیند؟"
						problem={problems.completion_message}
						hint="اول همین پیام دیده می‌شود؛ بعد از آن، یک دکمهٔ کوچک «تو هم برای دوستت بساز»."
					>
						<textarea
							id={fieldId("completion_message")}
							rows={3}
							maxLength={1000}
							value={d.completion_message}
							disabled={locked}
							aria-invalid={!!problems.completion_message}
							onChange={(e) => set({ completion_message: e.target.value })}
						/>
					</Field>
				</section>

				<div className="gmb-extras">
					<h2 className="gmb-extras-h">تنظیمات بیشتر</h2>
					{sections.map((s) => {
						const isOpen = openSection === s.key;
						const bad = Object.keys(problems).some((k) => sectionOf(k) === s.key);
						return (
							<section key={s.key} className="bd-panel gmb-extra" data-problem={bad ? true : undefined}>
								<h3>
									<button type="button" id={`gmb-sec-${s.key}`} className="gmb-extra-toggle" aria-expanded={isOpen} aria-controls={`gmb-sec-body-${s.key}`} onClick={() => setOpenSection(isOpen ? null : s.key)}>
										<span>
											<b>{s.title}</b>
											<small>{s.summary}</small>
										</span>
										{bad ? (
											<span className="bd-tag gmb-need">
												<Icon name="circle-alert" /> نیاز به تکمیل
											</span>
										) : null}
										<Icon name="chevron-down" />
									</button>
								</h3>
								{isOpen ? (
									<div id={`gmb-sec-body-${s.key}`} className="gmb-extra-body">
										{s.body}
									</div>
								) : null}
							</section>
						);
					})}
				</div>

				<div className="gmb-footer">
					{saveLine}
					<button type="button" className="bd-action" onClick={onNext}>
						بعدی: امتحان <Icon name="arrow-left" />
					</button>
				</div>
				<p ref={announce} className="gmb-sr" role="status" aria-live="polite" />
			</div>
			<aside className="gmb-preview-col" aria-label="پیش‌نمایش زنده">
				{preview}
			</aside>
			<button type="button" className="bd-secondary gmb-preview-fab" aria-haspopup="dialog" onClick={() => setSheet(true)}>
				<Icon name="eye" /> پیش‌نمایش
			</button>
			{sheet ? (
				<PreviewSheet onClose={() => setSheet(false)}>
					<Preview d={d} focus={focus} />
				</PreviewSheet>
			) : null}
		</div>
	);
}

function sectionOf(path: string): Section | null {
	if (/^leaderboard\./.test(path)) return "board";
	if (/^(starts_at|ends_at|availability\.|capacity)/.test(path)) return "schedule";
	if (/^audience\./.test(path)) return "audience";
	if (/^(budget_points|finish_points|hint_penalty)$/.test(path)) return "rewards";
	return null;
}

/** The preview on a phone: a dialog over the page (Escape, Back and «بستن» close it; focus returns). */
function PreviewSheet({ onClose, children }: { onClose: () => void; children: ReactNode }) {
	const panel = useRef<HTMLDivElement>(null);
	useBackHandler(true, onClose);
	useEffect(() => {
		const back = document.activeElement as HTMLElement | null;
		panel.current?.querySelector<HTMLElement>("button")?.focus();
		const onKey = (e: KeyboardEvent) => {
			if (e.key === "Escape") onClose();
			if (e.key === "Tab") e.preventDefault(); // (one control: focus stays on «بستن»)
		};
		document.addEventListener("keydown", onKey);
		return () => {
			document.removeEventListener("keydown", onKey);
			back?.focus?.();
		};
	}, [onClose]);
	return (
		<div className="gmb-sheet-backdrop" role="presentation" onClick={(e) => e.target === e.currentTarget && onClose()}>
			<div ref={panel} className="gmb-sheet" role="dialog" aria-modal="true" aria-label="پیش‌نمایش">
				<button type="button" className="bd-secondary gmb-sheet-close" onClick={onClose}>
					<Icon name="x" /> بستن پیش‌نمایش
				</button>
				{children}
			</div>
		</div>
	);
}
