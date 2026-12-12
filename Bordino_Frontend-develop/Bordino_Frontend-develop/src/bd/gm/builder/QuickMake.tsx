"use client";

import { useEffect, useRef, useState } from "react";

import axios from "axios";
import Link from "next/link";
import { useRouter } from "next/navigation";

import Icon from "../../Icon";
import { fa } from "../../format";
import { PhotoError, openPhoto } from "../../photo";
import { LoadState, Notice } from "../../ui";
import CreatorShell, { GM } from "../CreatorShell";
import { type GameSummary, type QuickAnswers, type QuickField, createQuickGame, fieldsOf, uploadImage, useTemplates } from "../api";

import { call, gameErrorMessage } from "@/api/games/request";

const MAX_PHOTOS = 3;
type Step = "about" | "photos";
type Photo = { name: string; url: string };

const saved = (template: string) => `gmq-${template}`;

/** The answers so far, kept in this tab (a reload or «قبلی» loses nothing; never sent until «بساز»). */
function load(template: string): { answers: QuickAnswers; photos: Photo[]; ai: boolean } {
	try {
		const raw = JSON.parse(sessionStorage.getItem(saved(template)) || "null");
		if (raw && typeof raw === "object")
			return { answers: raw.answers ?? {}, photos: Array.isArray(raw.photos) ? raw.photos.slice(0, MAX_PHOTOS) : [], ai: raw.ai !== false };
	} catch {
		// (nothing kept)
	}
	return { answers: {}, photos: [], ai: true };
}

/** One «بساز» = one game: a second tap gets the same answer; a lost answer looks for the game first. */
const inflight = new Map<string, Promise<string>>();
function createOnce(template: string, answers: QuickAnswers, photos: string[], ai: boolean): Promise<string> {
	const running = inflight.get(template);
	if (running) return running;
	const started = Date.now();
	const job = (async () => {
		try {
			return (await createQuickGame(template, answers, photos, ai)).game.id;
		} catch (e) {
			if (!axios.isAxiosError(e) || e.response) throw e;
			const { games } = await call<{ games: GameSummary[] }>("get", "gm/games/");
			const made = games
				.filter((g) => g.category === "personal" && g.template === template && g.status === "draft" && new Date(g.create_time).getTime() >= started - 120_000)
				.sort((a, b) => b.create_time.localeCompare(a.create_time))[0];
			if (made) return made.id;
			throw e;
		}
	})();
	inflight.set(template, job);
	void job.catch(() => undefined).finally(() => inflight.delete(template));
	return job;
}

/** What still needs an answer, by field (checked again by the server). */
function missing(form: QuickField[], answers: QuickAnswers): Record<string, string> {
	const out: Record<string, string> = {};
	for (const f of form) {
		const v = answers[f.id];
		const empty = Array.isArray(v) ? v.length === 0 : !String(v ?? "").trim();
		if (f.required && empty) out[f.id] = f.kind === "choice" || f.kind === "multi" ? "یکی را انتخاب کن." : "این را لازم داریم.";
		else if (typeof v === "string" && v.length > f.max) out[f.id] = `حداکثر ${fa(f.max)} حرف.`;
	}
	return out;
}

/**
 * Steps 2 and 3 of a personal game (2026-12-12, after joygram.io): «برای کیه؟» — a few questions about
 * the person, in plain words — then up to three photos (optional). «بساز و ببین» makes the game written
 * from the answers and opens it full screen, as the friend will see it.
 */
export default function QuickMake() {
	const router = useRouter();
	const templates = useTemplates();
	const [template, setTemplate] = useState<string | null>(null);
	const [step, setStepState] = useState<Step>("about");
	const [answers, setAnswers] = useState<QuickAnswers>({});
	const [photos, setPhotos] = useState<Photo[]>([]);
	const [ai, setAi] = useState(true);
	const [errors, setErrors] = useState<Record<string, string>>({});
	const [problem, setProblem] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);
	const ready = useRef(false);
	const heading = useRef<HTMLHeadingElement>(null);
	useEffect(() => {
		const key = new URLSearchParams(window.location.search).get("template");
		setTemplate(key);
		if (key) {
			const kept = load(key);
			setAnswers(kept.answers);
			setPhotos(kept.photos);
			setAi(kept.ai);
		}
		ready.current = true;
		// The browser's Back goes from the photos to the questions (not out of the page).
		const back = () => setStepState(window.history.state?.gmq === "photos" ? "photos" : "about");
		window.addEventListener("popstate", back);
		return () => window.removeEventListener("popstate", back);
	}, []);
	useEffect(() => {
		if (ready.current && template) sessionStorage.setItem(saved(template), JSON.stringify({ answers, photos, ai }));
	}, [template, answers, photos, ai]);
	useEffect(() => {
		heading.current?.focus();
		window.scrollTo({ top: 0 });
	}, [step]);
	const t = (templates.data?.result?.templates ?? []).find((x) => x.id === template);
	const form = t?.form ?? [];
	const setStep = (next: Step) => {
		if (next === "photos") window.history.pushState({ ...window.history.state, gmq: "photos" }, "");
		setStepState(next);
	};
	const set = (id: string, value: string | string[]) => {
		setAnswers((a) => {
			const next = { ...a, [id]: value };
			// «عاشقانه» is only for a partner
			if (id === "relation" && value !== "love" && next.tone === "romantic") next.tone = "warm";
			return next;
		});
		setErrors((e) => {
			if (!e[id]) return e;
			const rest = { ...e };
			delete rest[id];
			return rest;
		});
	};
	const toPhotos = () => {
		const found = missing(form, answers);
		setErrors(found);
		const first = form.find((f) => found[f.id]);
		if (first) {
			document.getElementById(`gmq-${first.id}`)?.focus();
			return;
		}
		setStep("photos");
	};
	const make = async () => {
		if (!template || busy) return;
		setBusy(true);
		setProblem(null);
		try {
			const id = await createOnce(template, answers, photos.map((p) => p.name), !!t?.ai && ai);
			sessionStorage.removeItem(saved(template));
			// (?new: the preview says how the AI writing went even when it was over before the page opened)
			router.replace(`${GM.preview(id)}?new=1`);
		} catch (e) {
			const fields = fieldsOf(e);
			// (a field's problem, or «about»: one for the answers as a whole) → back to the questions
			const about = Object.fromEntries(Object.entries(fields).filter(([k]) => k === "about" || k.startsWith("about.")).map(([k, v]) => [k === "about" ? "about" : k.slice(6), v]));
			if (Object.keys(about).length) {
				setErrors(about);
				setStepState("about");
				window.history.back();
			}
			if (fields.photos) setPhotos([]);
			// (the answers' own messages say it; the general «چند جواب هنوز کامل نیست» only when there are none)
			setProblem(Object.keys(about).length ? null : gameErrorMessage(e));
			setBusy(false);
		}
	};
	const loading = !templates.data || template === null;
	return (
		<CreatorShell nav="create" title="برای کیه؟" heading={false}>
			<div className="gmq gmq-make">
				<div className="gmq-top">
					{step === "about" ? (
						<Link className="bd-text-btn" href={template ? `${GM.create}?template=${encodeURIComponent(template)}` : GM.create}>
							<Icon name="arrow-right" /> قالب‌ها
						</Link>
					) : (
						<button type="button" className="bd-text-btn" onClick={() => window.history.back()}>
							<Icon name="arrow-right" /> قبلی
						</button>
					)}
					<p className="gmq-count">{step === "about" ? "قدم ۲ از ۳" : "قدم ۳ از ۳"}</p>
				</div>
				{loading ? <LoadState loading={templates.isLoading} error={templates.error} onRetry={templates.refetch} /> : null}
				{!loading && !t?.form ? (
					<Notice>
						این قالب سؤال‌های «برای کیه؟» ندارد. <Link href={GM.create}>برگشت به قالب‌ها</Link>
					</Notice>
				) : null}
				{t?.form && step === "about" ? (
					<form
						className="gmq-card"
						noValidate
						onSubmit={(e) => {
							e.preventDefault();
							toPhotos();
						}}
					>
						<p className="gmq-kicker">
							<Icon name="heart" /> {t.name}
						</p>
						<h2 ref={heading} tabIndex={-1} className="gmq-title">
							برای کیه؟
						</h2>
						<p className="bd-muted gmq-lead">چند تا سؤال دربارهٔ اون. متن بازی رو ما از جواب‌هات می‌نویسیم؛ بعداً هر جاشو بخوای عوض می‌کنی.</p>
						{form.map((f) => (
							<QuickInput key={f.id} f={f} value={answers[f.id]} answers={answers} error={errors[f.id]} onChange={(v) => set(f.id, v)} />
						))}
						{t.ai ? <AiSwitch on={ai} onChange={setAi} name={typeof answers.to === "string" ? answers.to.trim() : ""} /> : null}
						{errors.about ? <Notice>{errors.about}</Notice> : null}
						{problem ? <Notice>{problem}</Notice> : null}
						<div className="gmq-cta">
							<button type="submit" className="bd-action gmq-go">
								بعدی <Icon name="arrow-left" />
							</button>
						</div>
					</form>
				) : null}
				{t?.form && step === "photos" ? (
					<div className="gmq-card">
						<h2 ref={heading} tabIndex={-1} className="gmq-title">
							چند تا عکس <small>(اختیاری)</small>
						</h2>
						<p className="bd-muted gmq-lead">
							تا {fa(MAX_PHOTOS)} عکس. اولی روی دعوت دیده می‌شه، بقیه کنار مرحله‌ها. نداری؟ رد شو؛ بعداً هم می‌شه اضافه کرد.
						</p>
						<Photos photos={photos} onChange={setPhotos} disabled={busy} />
						{problem ? <Notice>{problem}</Notice> : null}
						<div className="gmq-cta">
							<button type="button" className="bd-action gmq-go" disabled={busy} aria-busy={busy} onClick={() => void make()}>
								{busy ? <Icon name="loader-circle" className="bd-spin" /> : <Icon name="sparkles" />} {busy ? "در حال ساختن…" : photos.length ? "بساز و ببین" : "فعلاً رد شو و بساز"}
							</button>
						</div>
						<small className="bd-muted gmq-note">چیزی برای کسی فرستاده نمی‌شه؛ اول خودت می‌بینیش.</small>
					</div>
				) : null}
			</div>
		</CreatorShell>
	);
}

/** «متن‌ها رو هوش مصنوعی بنویسه» (only while the writer is there; on unless turned off). */
function AiSwitch({ on, onChange, name }: { on: boolean; onChange: (v: boolean) => void; name: string }) {
	return (
		<div className={`gmq-ai${on ? " gmq-ai-on" : ""}`}>
			<button type="button" role="switch" aria-checked={on} aria-describedby="gmq-ai-note" className="gmq-ai-switch" onClick={() => onChange(!on)}>
				<span className="gmq-ai-icon" aria-hidden="true">
					<Icon name="sparkles" />
				</span>
				<span className="gmq-ai-label">متن‌ها رو هوش مصنوعی بنویسه</span>
				<span className="gmq-ai-track" aria-hidden="true">
					<span />
				</span>
			</button>
			<small id="gmq-ai-note" className="bd-muted">
				{on
					? `از روی همین جواب‌ها، مخصوص ${name || "اون"}. جواب سؤال‌ها، گزینه‌ها و جای هدیه همون می‌مونه که گفتی؛ بعداً هم هر متنی رو بخوای عوض می‌کنی. جواب‌هات فقط برای همین نوشتن به سرویس هوش مصنوعی فرستاده می‌شه.`
					: "خاموشه: متن‌های آمادهٔ ما رو می‌ذاریم، با همین جواب‌ها."}
			</small>
		</div>
	);
}

function QuickInput({
	f,
	value,
	answers,
	error,
	onChange,
}: {
	f: QuickField;
	value: string | string[] | undefined;
	answers: QuickAnswers;
	error?: string;
	onChange: (v: string | string[]) => void;
}) {
	const id = `gmq-${f.id}`;
	const hintId = `${id}-hint`;
	const errId = `${id}-err`;
	const describedBy = [f.hint ? hintId : "", error ? errId : ""].filter(Boolean).join(" ") || undefined;
	const label = (
		<>
			{f.label}
			{f.required ? <span className="gmq-req" aria-hidden="true"> *</span> : null}
		</>
	);
	if (f.kind === "choice" || f.kind === "multi") {
		const multi = f.kind === "multi";
		const picked = multi ? (Array.isArray(value) ? value : []) : typeof value === "string" ? value : f.default ?? "";
		const options = (f.options ?? []).filter((o) => !(f.id === "tone" && o.value === "romantic" && answers.relation !== "love"));
		return (
			<fieldset className={`gmq-field${error ? " gmq-field-bad" : ""}`} aria-describedby={describedBy}>
				<legend>{label}</legend>
				<div className="gmq-options" role={multi ? "group" : "radiogroup"} aria-required={f.required || undefined} aria-invalid={!!error || undefined}>
					{options.map((o, i) => {
						const on = multi ? (picked as string[]).includes(o.value) : picked === o.value;
						return (
							<button
								key={o.value}
								id={i === 0 ? id : undefined}
								type="button"
								role={multi ? "checkbox" : "radio"}
								aria-checked={on}
								className="gmq-chip"
								onClick={() => onChange(multi ? (on ? (picked as string[]).filter((x) => x !== o.value) : [...(picked as string[]), o.value]) : o.value)}
							>
								{multi && on ? <Icon name="check" /> : null}
								{o.label}
							</button>
						);
					})}
				</div>
				{f.hint ? <small id={hintId} className="bd-muted">{f.hint}</small> : null}
				{error ? <small id={errId} className="gmq-error">{error}</small> : null}
			</fieldset>
		);
	}
	const text = typeof value === "string" ? value : "";
	const common = {
		id,
		value: text,
		maxLength: f.max,
		placeholder: f.placeholder || undefined,
		"aria-describedby": describedBy,
		"aria-invalid": !!error || undefined,
		required: f.required,
		onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => onChange(e.target.value),
	};
	return (
		<div className={`gmq-field${error ? " gmq-field-bad" : ""}`}>
			<label htmlFor={id}>{label}</label>
			{f.kind === "note" ? <textarea rows={3} {...common} /> : <input type="text" autoComplete="off" {...common} />}
			{f.hint ? <small id={hintId} className="bd-muted">{f.hint}</small> : null}
			{error ? <small id={errId} className="gmq-error">{error}</small> : null}
		</div>
	);
}

/** Up to three photos: each opened on the phone (any format it can show, shrunk), sent as a JPEG. */
function Photos({ photos, onChange, disabled }: { photos: Photo[]; onChange: (p: Photo[]) => void; disabled: boolean }) {
	const input = useRef<HTMLInputElement>(null);
	const [busy, setBusy] = useState(0);
	const [problem, setProblem] = useState<string | null>(null);
	const latest = useRef(photos);
	latest.current = photos;
	const add = async (files: File[]) => {
		setProblem(null);
		const room = MAX_PHOTOS - latest.current.length;
		if (files.length > room) setProblem(`فقط ${fa(MAX_PHOTOS)} عکس؛ ${fa(Math.max(0, room))} تای اول برداشته شد.`);
		for (const file of files.slice(0, Math.max(0, room))) {
			setBusy((n) => n + 1);
			try {
				const canvas = await openPhoto(file);
				const blob = await new Promise<Blob>((ok, fail) => canvas.toBlob((b) => (b ? ok(b) : fail(new PhotoError("این عکس آماده نشد؛ عکس دیگری انتخاب کن."))), "image/jpeg", 0.86));
				const up = await uploadImage(blob);
				latest.current = [...latest.current, { name: up.name, url: up.url || `/media/${up.name}` }].slice(0, MAX_PHOTOS);
				onChange(latest.current);
			} catch (e) {
				setProblem(e instanceof PhotoError ? e.message : gameErrorMessage(e));
			} finally {
				setBusy((n) => n - 1);
			}
		}
	};
	return (
		<div className="gmq-photos">
			<ul className="gmq-photo-list" aria-label="عکس‌های انتخاب‌شده">
				{photos.map((p, i) => (
					<li key={p.name} className="gmq-photo">
						<img src={`/media/${p.name}`} alt={`عکس ${fa(i + 1)}`} />
						<small>{i === 0 ? "روی دعوت" : `کنار مرحلهٔ ${fa(i)}`}</small>
						<button type="button" className="gmq-photo-x" aria-label={`حذف عکس ${fa(i + 1)}`} disabled={disabled} onClick={() => onChange(photos.filter((x) => x.name !== p.name))}>
							<Icon name="x" />
						</button>
					</li>
				))}
				{photos.length + busy < MAX_PHOTOS ? (
					<li>
						<button type="button" className="gmq-photo-add" disabled={disabled} onClick={() => input.current?.click()}>
							<Icon name="camera" />
							<span>{photos.length ? "یه عکس دیگه" : "انتخاب عکس"}</span>
						</button>
					</li>
				) : null}
				{busy ? (
					<li className="gmq-photo gmq-photo-busy" aria-live="polite">
						<Icon name="loader-circle" className="bd-spin" />
						<small>در حال آماده کردن…</small>
					</li>
				) : null}
			</ul>
			<input
				ref={input}
				type="file"
				accept="image/*"
				multiple
				hidden
				onChange={(e) => {
					const files = Array.from(e.target.files ?? []);
					e.target.value = "";
					void add(files);
				}}
			/>
			{problem ? <Notice>{problem}</Notice> : null}
			<small className="bd-muted gm-copyright">فقط عکسی که خودت گرفته‌ای یا اجازهٔ استفاده‌اش را داری.</small>
		</div>
	);
}
