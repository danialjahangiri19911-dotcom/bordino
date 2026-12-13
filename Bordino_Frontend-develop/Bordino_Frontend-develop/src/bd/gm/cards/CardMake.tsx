"use client";

import { useEffect, useRef, useState } from "react";

import Link from "next/link";
import { useRouter } from "next/navigation";

import { useBdStyle } from "../../appearance";
import Icon from "../../Icon";
import { fa } from "../../format";
import { PhotoError, openPhoto } from "../../photo";
import { LoadState, Notice } from "../../ui";
import CreatorShell, { GM } from "../CreatorShell";
import { fieldsOf, uploadImage } from "../api";
import { type CardAbout, type CardField, type PhotoRules, createCard, photoRules, uploadVoice, useCardCatalog } from "./api";
import VoiceRecorder, { type Voice } from "./VoiceRecorder";

import { gameErrorMessage } from "@/api/games/request";

import "../builder/builder.css";
import "./cards.css";

type Step = "about" | "photos" | "voice";
type Photo = { name: string; url: string; caption?: string; date?: string };
const STEPS: Step[] = ["about", "photos", "voice"];

const key = (template: string, purpose: string) => `gmc-${template}-${purpose}`;

function load(k: string): { about: CardAbout; photos: Photo[]; voice: Voice | null; ai: boolean } {
	try {
		const raw = JSON.parse(sessionStorage.getItem(k) || "null");
		if (raw && typeof raw === "object") return { about: raw.about ?? {}, photos: Array.isArray(raw.photos) ? raw.photos : [], voice: raw.voice ?? null, ai: raw.ai !== false };
	} catch {
		// (nothing kept)
	}
	return { about: {}, photos: [], voice: null, ai: true };
}

/** One «بساز» = one card, even after a double tap. */
const inflight = new Map<string, Promise<string>>();

/**
 * Steps 2–4 of a card (2026-12-12, after joygram.io): «برای کیه؟» (who, from whom, the relation, the
 * tone, their own words), up to six photos, then a voice note (recorded here or picked; «نوار صدا»
 * needs one). «بساز» makes the card and opens it full screen, as they will see it.
 */
export default function CardMake() {
	const router = useRouter();
	const catalog = useCardCatalog();
	const look = useBdStyle();
	const [ids, setIds] = useState<{ template: string; purpose: string } | null>(null);
	const [step, setStepState] = useState<Step>("about");
	const [about, setAbout] = useState<CardAbout>({});
	const [photos, setPhotos] = useState<Photo[]>([]);
	const [voice, setVoice] = useState<Voice | null>(null);
	const [ai, setAi] = useState(true);
	const [errors, setErrors] = useState<Record<string, string>>({});
	const [problem, setProblem] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);
	const ready = useRef(false);
	const heading = useRef<HTMLHeadingElement>(null);
	useEffect(() => {
		const q = new URLSearchParams(window.location.search);
		const template = q.get("template") || "";
		const purpose = q.get("purpose") || "";
		setIds({ template, purpose });
		const kept = load(key(template, purpose));
		setAbout(kept.about);
		setPhotos(kept.photos);
		setVoice(kept.voice);
		setAi(kept.ai);
		ready.current = true;
		const back = () => setStepState((window.history.state?.gmc as Step) || "about");
		window.addEventListener("popstate", back);
		return () => window.removeEventListener("popstate", back);
	}, []);
	useEffect(() => {
		if (ready.current && ids) sessionStorage.setItem(key(ids.template, ids.purpose), JSON.stringify({ about, photos, voice, ai }));
	}, [ids, about, photos, voice, ai]);
	useEffect(() => {
		heading.current?.focus();
		window.scrollTo({ top: 0 });
	}, [step]);

	const data = catalog.data?.result;
	const t = data?.templates.find((x) => x.id === ids?.template);
	const purpose = data?.purposes.find((x) => x.id === ids?.purpose);
	const form = data?.form ?? [];
	const voiceRequired = t?.voice === "required";
	const rules = photoRules(t, data?.limits.photos ?? 6);
	const fewPhotos = photos.length < rules.min;
	const go = (next: Step) => {
		window.history.pushState({ ...window.history.state, gmc: next }, "");
		setStepState(next);
	};
	const set = (id: string, value: string) => {
		setAbout((a) => {
			const n = { ...a, [id]: value };
			if (id === "relation" && value !== "love" && n.tone === "romantic") n.tone = "warm";
			return n;
		});
		setErrors((e) => {
			const rest = { ...e };
			delete rest[id];
			return rest;
		});
	};
	const toPhotos = () => {
		const found: Record<string, string> = {};
		for (const f of form) {
			const v = (about[f.id] ?? "").trim();
			if (f.required && !v) found[f.id] = f.kind === "choice" ? "یکی را انتخاب کن." : "این را لازم داریم.";
			else if (v.length > f.max) found[f.id] = `حداکثر ${fa(f.max)} حرف.`;
		}
		setErrors(found);
		const first = form.find((f) => found[f.id]);
		if (first) {
			document.getElementById(`gmc-f-${first.id}`)?.focus();
			return;
		}
		go("photos");
	};
	const make = async () => {
		if (!ids || !t || busy) return;
		if (voiceRequired && !voice) {
			setProblem("این قالب با صدای خودت ساخته می‌شه؛ اول یه صدا ضبط کن.");
			return;
		}
		setBusy(true);
		setProblem(null);
		const k = key(ids.template, ids.purpose);
		try {
			let job = inflight.get(k);
			if (!job) {
				job = createCard({
					template: ids.template,
					purpose: ids.purpose,
					about: { ...about, tone: about.tone || "warm" },
					photos: photos.map((p) => ({ name: p.name, caption: (p.caption ?? "").trim(), ...(rules.dates ? { date: (p.date ?? "").trim() } : {}) })),
					voice: voice?.id ?? null,
					look,
					ai: !!data?.ai && ai,
				}).then((r) => r.card.id);
				inflight.set(k, job);
				void job.catch(() => undefined).finally(() => inflight.delete(k));
			}
			const id = await job;
			sessionStorage.removeItem(k);
			router.replace(`${GM.card(id)}?new=1`);
		} catch (e) {
			const fields = fieldsOf(e);
			const back = Object.fromEntries(Object.entries(fields).filter(([f]) => f.startsWith("about.")).map(([f, v]) => [f.slice(6), v]));
			if (Object.keys(back).length) {
				setErrors(back);
				setStepState("about");
			}
			if (fields.photos) setPhotos([]);
			const captionBad = Object.keys(fields).some((f) => f.startsWith("photos."));
			if (captionBad) {
				setErrors(fields);
				setStepState("photos");
			}
			if (fields.voice) setVoice(null);
			setProblem(Object.keys(back).length ? "چند جواب هنوز کامل نیست." : gameErrorMessage(e));
			setBusy(false);
		}
	};

	const n = STEPS.indexOf(step) + 2;
	return (
		<CreatorShell nav="cards" title="کارت پستال تازه" heading={false}>
			<div className="gmq gmc-make">
				<div className="gmq-top">
					{step === "about" ? (
						<Link className="bd-text-btn" href={ids ? `${GM.cardNew}?purpose=${encodeURIComponent(ids.purpose)}&template=${encodeURIComponent(ids.template)}` : GM.cardNew}>
							<Icon name="arrow-right" /> قالب‌ها
						</Link>
					) : (
						<button type="button" className="bd-text-btn" onClick={() => window.history.back()}>
							<Icon name="arrow-right" /> قبلی
						</button>
					)}
					<p className="gmq-count">
						قدم {fa(n)} از ۴
					</p>
				</div>
				{!data ? <LoadState loading={catalog.isLoading} error={catalog.error} onRetry={catalog.refetch} /> : null}
				{data && !t ? (
					<Notice>
						این قالب پیدا نشد. <Link href={GM.cardNew}>برگشت به قالب‌ها</Link>
					</Notice>
				) : null}
				{t && step === "about" ? (
					<form
						className="gmq-card"
						noValidate
						onSubmit={(e) => {
							e.preventDefault();
							toPhotos();
						}}
					>
						<p className="gmq-kicker">
							{t.emoji} {t.name}
							{purpose ? ` · ${purpose.label}` : ""}
						</p>
						<h2 ref={heading} tabIndex={-1} className="gmq-title">
							برای کیه؟
						</h2>
						<p className="bd-muted gmq-lead">بگو برای کیه و چه حسی داره؛ متن کارت رو از همین می‌نویسیم و بعداً هر جاشو بخوای عوض می‌کنی.</p>
						{form
							.filter((f) => !f.ai_only || ai)
							.map((f) => (
								<CardInput key={f.id} f={f} value={about[f.id] ?? ""} relation={about.relation} error={errors[f.id]} onChange={(v) => set(f.id, v)} />
							))}
						{data?.ai ? (
							<div className={`gmq-ai${ai ? " gmq-ai-on" : ""}`}>
								<button type="button" role="switch" aria-checked={ai} aria-describedby="gmc-ai-note" className="gmq-ai-switch" onClick={() => setAi(!ai)}>
									<span className="gmq-ai-icon" aria-hidden="true">
										<Icon name="sparkles" />
									</span>
									<span className="gmq-ai-label">متن‌ها رو هوش مصنوعی بنویسه</span>
									<span className="gmq-ai-track" aria-hidden="true">
										<span />
									</span>
								</button>
								<small id="gmc-ai-note" className="bd-muted">
									{ai
										? "از روی همین جواب‌ها، مخصوص اون. اگه نامه رو خودت نوشتی، دست نمی‌خوره. جواب‌هات فقط برای همین نوشتن به سرویس هوش مصنوعی فرستاده می‌شه."
										: "خاموشه: متن‌های آمادهٔ ما رو می‌ذاریم."}
								</small>
							</div>
						) : null}
						{problem ? <Notice>{problem}</Notice> : null}
						<div className="gmq-cta">
							<button type="submit" className="bd-action gmq-go">
								بعدی <Icon name="arrow-left" />
							</button>
						</div>
					</form>
				) : null}
				{t && step === "photos" ? (
					<div className="gmq-card">
						<h2 ref={heading} tabIndex={-1} className="gmq-title">
							عکس‌هاتون {rules.min ? <small>(حداقل {fa(rules.min)} تا)</small> : <small>(اختیاری)</small>}
						</h2>
						<p className="bd-muted gmq-lead">{PHOTO_LEAD[t.kind ?? ""]?.(rules) ?? `تا ${fa(rules.max)} عکس؛ مثل پولاروید یکی‌یکی نشونش می‌دیم. زیر هر کدوم اگه بخوای یه جمله بنویس. نداری؟ رد شو؛ بعداً هم می‌شه اضافه کرد.`}</p>
						<CardPhotos max={rules.max} photos={photos} onChange={setPhotos} />
						<PhotoCaptions photos={photos} errors={errors} onChange={setPhotos} rules={rules} />
						{fewPhotos && photos.length ? <small className="bd-muted">{fa(rules.min - photos.length)} عکس دیگه لازمه.</small> : null}
						<div className="gmq-cta">
							<button type="button" className="bd-action gmq-go" disabled={fewPhotos} onClick={() => go("voice")}>
								{fewPhotos ? `حداقل ${fa(rules.min)} عکس` : photos.length ? "بعدی" : "فعلاً رد شو"} <Icon name="arrow-left" />
							</button>
						</div>
					</div>
				) : null}
				{t && step === "voice" ? (
					<div className="gmq-card">
						<h2 ref={heading} tabIndex={-1} className="gmq-title">
							یه صدا برای {about.to || "اون"} {voiceRequired ? null : <small>(اختیاری)</small>}
						</h2>
						<p className="bd-muted gmq-lead">همون چیزی رو بگو که واقعاً دلت می‌خواد بگی؛ تا یه دقیقه. وقتی کارت رو باز کنه، صدات رو می‌شنوه.</p>
						<VoiceRecorder voice={voice} onChange={setVoice} maxSeconds={data?.limits.voice_seconds ?? 60} maxBytes={data?.limits.voice_bytes ?? 3 * 1024 * 1024} upload={uploadVoice} />
						{problem ? <Notice>{problem}</Notice> : null}
						<div className="gmq-cta">
							<button type="button" className="bd-action gmq-go" disabled={busy || (voiceRequired && !voice)} aria-busy={busy} onClick={() => void make()}>
								{busy ? <Icon name="loader-circle" className="bd-spin" /> : <Icon name="sparkles" />} {busy ? "در حال ساختن…" : voice || voiceRequired ? "بساز و ببین" : "بدون صدا بساز"}
							</button>
						</div>
						<small className="bd-muted gmq-note">چیزی برای کسی فرستاده نمی‌شه؛ اول خودت می‌بینیش.</small>
					</div>
				) : null}
			</div>
		</CreatorShell>
	);
}

function CardInput({ f, value, relation, error, onChange }: { f: CardField; value: string; relation?: string; error?: string; onChange: (v: string) => void }) {
	const id = `gmc-f-${f.id}`;
	const hintId = `${id}-hint`;
	const errId = `${id}-err`;
	const describedBy = [f.hint ? hintId : "", error ? errId : ""].filter(Boolean).join(" ") || undefined;
	const label = (
		<>
			{f.label}
			{f.required ? <span className="gmq-req" aria-hidden="true"> *</span> : null}
		</>
	);
	if (f.kind === "choice") {
		const picked = value || f.default || "";
		const options = (f.options ?? []).filter((o) => !(f.id === "tone" && o.value === "romantic" && relation !== "love"));
		return (
			<fieldset className={`gmq-field${error ? " gmq-field-bad" : ""}`} aria-describedby={describedBy}>
				<legend>{label}</legend>
				<div className="gmq-options" role="radiogroup" aria-required={f.required || undefined} aria-invalid={!!error || undefined}>
					{options.map((o, i) => (
						<button key={o.value} id={i === 0 ? id : undefined} type="button" role="radio" aria-checked={picked === o.value} className="gmq-chip" onClick={() => onChange(o.value)}>
							{o.label}
						</button>
					))}
				</div>
				{f.hint ? <small id={hintId} className="bd-muted">{f.hint}</small> : null}
				{error ? <small id={errId} className="gmq-error">{error}</small> : null}
			</fieldset>
		);
	}
	const common = {
		id,
		value,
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
			{f.kind === "note" ? <textarea rows={f.id === "message" ? 5 : 3} {...common} /> : <input type="text" autoComplete="off" {...common} />}
			{f.hint ? <small id={hintId} className="bd-muted">{f.hint}</small> : null}
			{error ? <small id={errId} className="gmq-error">{error}</small> : null}
		</div>
	);
}

/** A line under each photo, only if the maker wants one (2026-12-12: none is written for them). */
/** What the photos step says for each card type (2026-12-13). */
const PHOTO_LEAD: Record<string, (r: PhotoRules) => string> = {
	voicenote: (r) => `تا ${fa(r.max)} عکس؛ مثل پولاروید روی دیوار می‌چسبونیمشون. اختیاریه؛ اصلِ این کارت صدای توئه.`,
	wheel: (r) => `${fa(r.min)} تا ${fa(r.max)} عکس؛ هر کدوم یه کابین چرخ‌وفلک. پشت هر عکس یه جمله بنویس؛ وقتی کابین رو باز کنه، می‌خونه‌ش.`,
	story: (r) => `${fa(r.min)} تا ${fa(r.max)} عکس، به ترتیب داستان‌تون. برای هر کدوم بنویس کِی بود و اون روز چی شد؛ روی نوار فیلم میاد.`,
	scrapbook: (r) => `${fa(r.min)} تا ${fa(r.max)} عکس؛ هر صفحهٔ دفترچه یکی. زیر هر عکس یه جملهٔ کوتاه بنویس، مثل دست‌خط.`,
};

export function PhotoCaptions({ photos, errors = {}, onChange, rules }: { photos: Photo[]; errors?: Record<string, string>; onChange: (p: Photo[]) => void; rules?: PhotoRules }) {
	const noteMax = rules?.noteMax ?? 40;
	const label = rules?.label ?? "زیرنویس";
	const set = (name: string, patch: Partial<Photo>) => onChange(photos.map((x) => (x.name === name ? { ...x, ...patch } : x)));
	if (!photos.length) return null;
	return (
		<div className="gmc-captions">
			{photos.map((p, i) => (
				<div key={p.name} className={`gmc-edit-photo${errors[`photos.${i}`] || errors[`photos.${i}.date`] ? " gmq-field-bad" : ""}`}>
					<img src={p.url} alt="" />
					<div className="gmc-edit-words">
						{rules?.dates ? (
							<input
								type="text"
								maxLength={24}
								placeholder="کِی؟ مثلاً پاییز ۱۴۰۲"
								aria-label={`زمان عکس ${fa(i + 1)}`}
								aria-invalid={!!errors[`photos.${i}.date`] || undefined}
								value={p.date ?? ""}
								onChange={(e) => set(p.name, { date: e.target.value })}
							/>
						) : null}
						{noteMax > 40 ? (
							<textarea
								rows={2}
								maxLength={noteMax}
								placeholder={rules?.placeholder || `${label} عکس ${fa(i + 1)} (اختیاری)`}
								aria-label={`${label} عکس ${fa(i + 1)}`}
								aria-invalid={!!errors[`photos.${i}`] || undefined}
								value={p.caption ?? ""}
								onChange={(e) => set(p.name, { caption: e.target.value })}
							/>
						) : (
							<input
								type="text"
								maxLength={noteMax}
								placeholder={rules?.placeholder || `${label} عکس ${fa(i + 1)} (اختیاری)`}
								aria-label={`${label} عکس ${fa(i + 1)}`}
								aria-invalid={!!errors[`photos.${i}`] || undefined}
								value={p.caption ?? ""}
								onChange={(e) => set(p.name, { caption: e.target.value })}
							/>
						)}
					</div>
				</div>
			))}
			{Object.keys(errors).some((k) => k.startsWith("photos.")) ? <small className="gmq-error">لینک یا آدرس سایت توی نوشته‌های عکس نمی‌شه گذاشت.</small> : null}
		</div>
	);
}

/** Up to six photos, each opened on the phone (any format it shows), shrunk and sent as a JPEG. */
export function CardPhotos({ max, photos, onChange }: { max: number; photos: Photo[]; onChange: (p: Photo[]) => void }) {
	const input = useRef<HTMLInputElement>(null);
	const [busy, setBusy] = useState(0);
	const [problem, setProblem] = useState<string | null>(null);
	const latest = useRef(photos);
	latest.current = photos;
	const add = async (files: File[]) => {
		setProblem(null);
		const room = max - latest.current.length;
		if (files.length > room) setProblem(`فقط ${fa(max)} عکس؛ ${fa(Math.max(0, room))} تای اول برداشته شد.`);
		for (const file of files.slice(0, Math.max(0, room))) {
			setBusy((x) => x + 1);
			try {
				const canvas = await openPhoto(file);
				const blob = await new Promise<Blob>((ok, fail) => canvas.toBlob((b) => (b ? ok(b) : fail(new PhotoError("این عکس آماده نشد؛ عکس دیگری انتخاب کن."))), "image/jpeg", 0.86));
				const up = await uploadImage(blob);
				latest.current = [...latest.current, { name: up.name, url: up.url || `/media/${up.name}` }].slice(0, max);
				onChange(latest.current);
			} catch (e) {
				setProblem(e instanceof PhotoError ? e.message : gameErrorMessage(e));
			} finally {
				setBusy((x) => x - 1);
			}
		}
	};
	return (
		<div className="gmq-photos">
			<ul className="gmq-photo-list" aria-label="عکس‌های انتخاب‌شده">
				{photos.map((p, i) => (
					<li key={p.name} className="gmq-photo">
						<img src={p.url} alt={`عکس ${fa(i + 1)}`} />
						<small>عکس {fa(i + 1)}</small>
						<button type="button" className="gmq-photo-x" aria-label={`حذف عکس ${fa(i + 1)}`} onClick={() => onChange(photos.filter((x) => x.name !== p.name))}>
							<Icon name="x" />
						</button>
					</li>
				))}
				{photos.length + busy < max ? (
					<li>
						<button type="button" className="gmq-photo-add" onClick={() => input.current?.click()}>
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
