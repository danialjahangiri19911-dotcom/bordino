"use client";

import { useEffect, useState } from "react";

import Link from "next/link";
import { useRouter } from "next/navigation";

import { lookClass } from "../../appearance";
import Icon from "../../Icon";
import { fa } from "../../format";
import { CopyButton, LoadState, Notice } from "../../ui";
import CreatorShell, { GM } from "../CreatorShell";
import { fieldsOf } from "../api";
import { CardPhotos, PhotoCaptions } from "./CardMake";
import CardPlayer from "./CardPlayer";
import { type CardSound, type Look, type Music, type MyCard, cardLink, deleteCard, longDate, photoRules, setCardLink, rewriteCard, textLimits, updateCard, uploadVoice, useCardCatalog, useMyCard } from "./api";
import MusicTrim, { SoundPlaces, placeSounds } from "./MusicTrim";
import { shapeFor } from "./PhotoCrop";
import VoiceRecorder, { type Voice } from "./VoiceRecorder";

import { gameErrorMessage } from "@/api/games/request";

import "../builder/builder.css";
import "./cards.css";

const LOOKS: { id: Look; label: string }[] = [
	{ id: "neu", label: "اسمورفی" },
	{ id: "brutal", label: "ماجراجویانه" },
	{ id: "neon", label: "نئونی" },
];

const AI_REASON: Record<string, string> = {
	refused: "هوش مصنوعی این بار ننوشت؛ متن‌های آمادهٔ ما سر جاشه.",
	busy: "سرویس شلوغ بود؛ متن‌های آمادهٔ ما سر جاشه. چند دقیقهٔ دیگه دوباره امتحان کن.",
	unavailable: "هوش مصنوعی الان در دسترس نیست؛ متن‌های آمادهٔ ما سر جاشه.",
	writer: "نوشتن تموم نشد؛ متن‌های آمادهٔ ما سر جاشه.",
	checks: "متنی که نوشت به کارت نمی‌خورد؛ متن‌های آمادهٔ ما سر جاشه.",
	edited: "خودت متن‌ها رو عوض کردی؛ دستشون نزدیم.",
	gone: "",
};

/**
 * One of my cards (2026-12-12): full screen, exactly as they will see it — then «ویرایش» (the texts,
 * photo captions, photos, voice, look), «فرستادن» (the link: copy, the phone's share, WhatsApp,
 * Telegram, with a warning that anyone holding the link sees the card). (2026-12-14) The link opens
 * for 3 months; the maker can switch it off and on, and «پاک کردن» deletes the card and everything
 * only it used. While the AI writes, the card waits for it.
 */
export default function CardStudio({ id }: { id: string }) {
	const router = useRouter();
	const [poll, setPoll] = useState<number | false>(false);
	const q = useMyCard(id, poll);
	const card = q.data?.result?.card;
	const writing = card?.ai?.state === "writing";
	useEffect(() => setPoll(writing ? 2000 : false), [writing]);
	const [sheet, setSheet] = useState<"edit" | "share" | "delete" | null>(null);
	const [busy, setBusy] = useState(false);
	const [fresh, setFresh] = useState(false);
	const [round, setRound] = useState(0);
	const [problem, setProblem] = useState<string | null>(null);
	useEffect(() => {
		const q = new URLSearchParams(window.location.search);
		if (q.get("new") === "1") {
			setFresh(true);
			window.history.replaceState(window.history.state, "", GM.card(id));
		}
	}, [id]);
	// the AI finished: play the card again with its texts
	useEffect(() => {
		if (card?.ai?.state === "done") setRound((r) => r + 1);
	}, [card?.ai?.state]);

	const notFound = (q.error as { response?: { status?: number } } | null)?.response?.status === 404;
	const again = async () => {
		setProblem(null);
		try {
			await rewriteCard(id);
			await q.refetch();
		} catch (e) {
			setProblem(gameErrorMessage(e));
		}
	};
	const remove = async () => {
		setBusy(true);
		try {
			await deleteCard(id);
			router.replace(GM.cards);
		} catch (e) {
			setProblem(gameErrorMessage(e));
			setSheet(null);
		} finally {
			setBusy(false);
		}
	};
	const switchLink = async (on: boolean) => {
		setProblem(null);
		setBusy(true);
		try {
			await setCardLink(id, on);
			await q.refetch();
		} catch (e) {
			setProblem(gameErrorMessage(e));
		} finally {
			setBusy(false);
		}
	};

	return (
		<CreatorShell nav="cards" title="کارت پستال" bare>
			{!card ? (
				notFound ? (
					<div className="gmc-closed">
						<b>این کارت پیدا نشد</b>
						<Link className="bd-action" href={GM.cards}>
							کارت‌های من
						</Link>
					</div>
				) : (
					<LoadState loading={q.isLoading} error={q.error} onRetry={q.refetch} />
				)
			) : (
				<div className={`gmc-page bd-product ${lookClass(card.look)}`}>
					<div className="gmc-studio-bar">
						<Link className="bd-text-btn" href={GM.cards}>
							<Icon name="arrow-right" /> کارت‌های من
						</Link>
						<span className="gmc-badge">{card.first_opened_at ? `باز شد (${fa(card.opens)} بار)` : fresh ? "پیش‌نمایش" : "هنوز باز نشده"}</span>
					</div>
					{writing ? (
						<div className="gmq-writing gmc-writing" role="status">
							<Icon name="sparkles" />
							<b>هوش مصنوعی داره متن کارت رو می‌نویسه…</b>
							<small className="bd-muted">چند ثانیه طول می‌کشه؛ بعد کارت از اول برات پخش می‌شه.</small>
						</div>
					) : (
						<CardPlayer
							key={round}
							card={card.card}
							mode="preview"
							end={
								<button type="button" className="bd-action" onClick={() => setSheet("share")}>
									<Icon name="share-2" /> بفرست برای {card.card.to}
								</button>
							}
						/>
					)}
					{card.ai && card.ai.state !== "writing" && (card.ai.state === "failed" || card.ai.again) ? (
						<div className="gmc-ai-line">
							<span>{card.ai.state === "failed" ? AI_REASON[card.ai.reason] || AI_REASON.writer : "متن‌ها رو هوش مصنوعی نوشت."}</span>
							{card.ai.again ? (
								<button type="button" className="bd-text-btn" onClick={() => void again()}>
									<Icon name="sparkles" /> یه نسخهٔ دیگه بنویس
								</button>
							) : null}
						</div>
					) : null}
					{problem ? <Notice>{problem}</Notice> : null}
					<LinkLine card={card} busy={busy} onSwitch={(on) => void switchLink(on)} onDelete={() => setSheet("delete")} />
					<div className="gmc-studio-actions">
						<button type="button" className="bd-secondary" onClick={() => setSheet("edit")} disabled={writing}>
							<Icon name="pencil" /> ویرایش
						</button>
						<button type="button" className="bd-action" onClick={() => setSheet("share")} disabled={writing}>
							<Icon name="share-2" /> فرستادن
						</button>
					</div>
					{sheet === "edit" ? (
						<EditSheet
							card={card}
							onClose={() => setSheet(null)}
							onSaved={() => {
								setSheet(null);
								void q.refetch().then(() => setRound((r) => r + 1));
							}}
						/>
					) : null}
					{sheet === "share" ? <ShareSheet card={card} busy={busy} onSwitch={(on) => void switchLink(on)} onClose={() => setSheet(null)} /> : null}
					{sheet === "delete" ? (
						<Sheet title="پاک کردن کارت" onClose={() => !busy && setSheet(null)}>
							<p className="gmc-delete-text">
								کارت <b>برای {card.card.to}</b> و لینکش، با همهٔ عکس‌ها، صدا و موسیقی‌اش <b>برای همیشه پاک می‌شن</b>؛ این کار برنمی‌گرده و کسی دیگه نمی‌تونه
								بازش کنه.
							</p>
							<small className="bd-muted">عکسی که توی کارت یا بازی دیگه‌ات هم هست، اونجا می‌مونه.</small>
							<div className="gmc-share-row">
								<button type="button" className="bd-action gmc-danger" onClick={() => void remove()} aria-busy={busy}>
									<Icon name={busy ? "loader-circle" : "trash-2"} className={busy ? "bd-spin" : undefined} /> آره، پاکش کن
								</button>
								<button type="button" className="bd-secondary" onClick={() => setSheet(null)}>
									نه، بمونه
								</button>
							</div>
						</Sheet>
					) : null}
				</div>
			)}
		</CreatorShell>
	);
}

function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
	useEffect(() => {
		const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
		window.addEventListener("keydown", esc);
		return () => window.removeEventListener("keydown", esc);
	}, [onClose]);
	return (
		<div className="gmc-sheet" onClick={(e) => e.target === e.currentTarget && onClose()}>
			<div className="gmc-sheet-body" role="dialog" aria-modal="true" aria-label={title}>
				<div className="gmc-sheet-head">
					<h2>{title}</h2>
					<button type="button" className="bd-text-btn" onClick={onClose} aria-label="بستن" autoFocus>
						<Icon name="x" />
					</button>
				</div>
				{children}
			</div>
		</div>
	);
}

/** Where the link stands: open until …, switched off, or over — with the switch and «پاک کردن کارت». */
function LinkLine({ card, busy, onSwitch, onDelete }: { card: MyCard; busy: boolean; onSwitch: (on: boolean) => void; onDelete: () => void }) {
	return (
		<div className="gmc-link-line" data-link={card.link}>
			<span className="gmc-link-state">
				<Icon name={card.link === "on" ? "clock" : card.link === "off" ? "eye-off" : "ban"} />
				{card.link === "on"
					? `لینک تا ${longDate(card.expires_at)} باز می‌مونه`
					: card.link === "off"
						? "لینک خاموشه؛ کسی نمی‌تونه کارت رو باز کنه"
						: "سه ماه این کارت تموم شده؛ لینکش دیگه باز نمی‌شه"}
			</span>
			<span className="gmc-link-buttons">
				{card.link === "expired" ? null : (
					<button type="button" className="bd-text-btn" onClick={() => onSwitch(card.link !== "on")} aria-busy={busy}>
						{card.link === "on" ? "خاموش کردن لینک" : "روشن کردن لینک"}
					</button>
				)}
				<button type="button" className="bd-text-btn gmc-danger-text" onClick={onDelete}>
					<Icon name="trash-2" /> پاک کردن کارت
				</button>
			</span>
		</div>
	);
}

function ShareSheet({ card, busy, onSwitch, onClose }: { card: MyCard; busy: boolean; onSwitch: (on: boolean) => void; onClose: () => void }) {
	const url = typeof window !== "undefined" ? `${window.location.origin}${cardLink(card.token)}` : cardLink(card.token);
	const text = `${card.card.to} جان، یه کارت برات ساختم 💌`;
	const [problem, setProblem] = useState<string | null>(null);
	const canShare = typeof navigator !== "undefined" && typeof navigator.share === "function";
	const share = async () => {
		try {
			await navigator.share({ title: card.card.title, text, url });
		} catch (e) {
			if ((e as Error)?.name !== "AbortError") setProblem("فرستادن نشد؛ لینک رو کپی کن.");
		}
	};
	const msg = encodeURIComponent(`${text}\n${url}`);
	if (card.link !== "on")
		return (
			<Sheet title={`فرستادن برای ${card.card.to}`} onClose={onClose}>
				{card.link === "off" ? (
					<>
						<p className="gmq-lead">لینک این کارت خاموشه؛ تا روشنش نکنی، کسی نمی‌تونه بازش کنه.</p>
						<button type="button" className="bd-action" onClick={() => onSwitch(true)} aria-busy={busy}>
							<Icon name="eye" /> روشن کردن لینک
						</button>
					</>
				) : (
					<p className="gmq-lead">سه ماه این کارت تموم شده و لینکش دیگه باز نمی‌شه. می‌تونی یه کارت تازه بسازی.</p>
				)}
			</Sheet>
		);
	return (
		<Sheet title={`فرستادن برای ${card.card.to}`} onClose={onClose}>
			<div className="gmc-link-warn" role="note">
				<Icon name="triangle-alert" />
				<p>
					<b>هر کسی این لینک رو داشته باشه، می‌تونه کارت رو باز کنه و ببینه</b> (عکس‌ها و صدات هم)؛ ورود هم نمی‌خواد. فقط برای خودِ {card.card.to} بفرستش و جای
					عمومی نذارش.
				</p>
			</div>
			<small className="bd-muted">
				این لینک تا <b>{longDate(card.expires_at)}</b> (سه ماه) باز می‌مونه. هر وقت خواستی می‌تونی خاموشش کنی یا کارت رو پاک کنی.
			</small>
			<div className="gmc-link">
				<code>{url}</code>
			</div>
			<div className="gmc-share-row">
				<CopyButton text={url} label="کپی لینک" visible />
				{canShare ? (
					<button type="button" className="bd-action" onClick={() => void share()}>
						<Icon name="share-2" /> فرستادن
					</button>
				) : null}
				<a className="bd-secondary" href={`https://wa.me/?text=${msg}`} target="_blank" rel="noopener noreferrer">
					<Icon name="message-circle" /> واتس‌اپ
				</a>
				<a className="bd-secondary" href={`https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(text)}`} target="_blank" rel="noopener noreferrer">
					<Icon name="send" /> تلگرام
				</a>
			</div>
			{problem ? <Notice>{problem}</Notice> : null}
			<small className="bd-muted">وقتی باز کنه، تو اعلان‌هات خبر می‌دیم.</small>
		</Sheet>
	);
}

function EditSheet({ card, onClose, onSaved }: { card: MyCard; onClose: () => void; onSaved: () => void }) {
	const catalog = useCardCatalog();
	const limits = catalog.data?.result?.limits;
	const v = card.card;
	const [title, setTitle] = useState(v.title);
	const [letter, setLetter] = useState(v.letter);
	const [sign, setSign] = useState(v.sign_off);
	const [voiceLabel, setVoiceLabel] = useState(v.voice_label);
	const [photos, setPhotos] = useState<{ name: string; url: string; caption: string; date?: string }[]>(v.photos.map((p) => ({ name: p.name, url: p.url, caption: p.caption, date: p.date })));
	const template = catalog.data?.result?.templates.find((x) => x.id === card.template);
	const rules = photoRules(template, limits?.photos ?? 6);
	const [voice, setVoice] = useState<Voice | null>(card.voice_id && v.voice ? { id: card.voice_id, url: v.voice.url, seconds: v.voice.seconds } : null);
	const [music, setMusic] = useState<Music | null>(card.music ?? null);
	const [sound, setSound] = useState<CardSound>({ ...(v.voice?.at ? { voice_at: v.voice.at } : {}), ...(v.music?.at ? { music_at: v.music.at } : {}) });
	const max = textLimits(catalog.data?.result);
	const [look, setLook] = useState<Look>(card.look);
	const [errors, setErrors] = useState<Record<string, string>>({});
	const [problem, setProblem] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);
	const needsVoice = template ? template.voice === "required" : card.template === "cassette";
	const save = async () => {
		if (needsVoice && !voice) {
			setProblem(`«${template?.name ?? "نوار صدا"}» بدون صدا نمی‌شه؛ یه صدا ضبط کن.`);
			return;
		}
		if (photos.length < rules.min) {
			setProblem(`این کارت حداقل ${rules.min.toLocaleString("fa-IR")} عکس لازم داره.`);
			return;
		}
		setBusy(true);
		setProblem(null);
		try {
			await updateCard(card.id, {
				title,
				letter,
				sign_off: sign,
				voice_label: voiceLabel,
				photos: photos.map((p) => ({ name: p.name, caption: p.caption, ...(rules.dates ? { date: p.date ?? "" } : {}) })),
				voice: voice?.id ?? null,
				music: music ? { id: music.id, start: music.start, end: music.end, fade: music.fade } : null,
				sound: placeSounds(!!voice, !!music, needsVoice, sound),
				look,
			});
			onSaved();
		} catch (e) {
			const f = fieldsOf(e);
			setErrors(f);
			setProblem(Object.keys(f).length ? "چند جا رو درست کن." : gameErrorMessage(e));
			setBusy(false);
		}
	};
	const field = (id: string, label: string, value: string, set: (s: string) => void, max: number, multi = false) => (
		<div className={`gmq-field${errors[id] ? " gmq-field-bad" : ""}`}>
			<label htmlFor={`gmc-e-${id}`}>{label}</label>
			{multi ? (
				<textarea id={`gmc-e-${id}`} rows={6} maxLength={max} value={value} onChange={(e) => set(e.target.value)} aria-invalid={!!errors[id] || undefined} />
			) : (
				<input id={`gmc-e-${id}`} type="text" maxLength={max} value={value} onChange={(e) => set(e.target.value)} aria-invalid={!!errors[id] || undefined} />
			)}
			{errors[id] ? <small className="gmq-error">{errors[id]}</small> : null}
		</div>
	);
	return (
		<Sheet title="ویرایش کارت" onClose={onClose}>
			{field("title", "تیتر", title, setTitle, max.title)}
			{field("letter", "نامه", letter, setLetter, max.letter, true)}
			{field("sign_off", "امضا", sign, setSign, max.sign_off)}
			<fieldset className="gmq-field">
				<legend>ظاهر کارت</legend>
				<div className="gmq-options gmc-looks" role="radiogroup">
					{LOOKS.map((l) => (
						<button key={l.id} type="button" role="radio" aria-checked={look === l.id} className="gmq-chip" onClick={() => setLook(l.id)}>
							{l.label}
						</button>
					))}
				</div>
			</fieldset>
			<b>عکس‌ها</b>
			<PhotoCaptions photos={photos} errors={errors} rules={rules} onChange={(next) => setPhotos(next.map((n) => ({ ...n, caption: n.caption ?? "" })))} />
			<CardPhotos
				max={rules.max}
				ratio={shapeFor(template?.kind)}
				photos={photos}
				onChange={(next) =>
					setPhotos(next.map((n) => ({ name: n.name, url: n.url, caption: n.caption ?? photos.find((p) => p.name === n.name)?.caption ?? "", date: n.date ?? photos.find((p) => p.name === n.name)?.date })))
				}
			/>
			<b>صدا و موسیقی</b>
			{voice ? field("voice_label", "جملهٔ بالای صدا", voiceLabel, setVoiceLabel, max.voice_label) : null}
			<VoiceRecorder voice={voice} onChange={setVoice} maxSeconds={limits?.voice_seconds ?? 60} maxBytes={limits?.voice_bytes ?? 3 * 1024 * 1024} upload={uploadVoice} />
			{limits?.music !== false ? (
				<>
					<b>موسیقی</b>
					<MusicTrim music={music} onChange={setMusic} limits={{ maxBytes: limits?.music_bytes ?? 15 * 1024 * 1024, clipMin: limits?.clip_min ?? 5, clipMax: limits?.clip_max ?? 120 }} />
				</>
			) : null}
			<SoundPlaces hasVoice={!!voice} hasMusic={!!music} voiceFixed={needsVoice} value={sound} onChange={setSound} />
			{problem ? <Notice>{problem}</Notice> : null}
			<button type="button" className="bd-action gmq-go" onClick={() => void save()} disabled={busy} aria-busy={busy}>
				{busy ? <Icon name="loader-circle" className="bd-spin" /> : <Icon name="check" />} ذخیره
			</button>
		</Sheet>
	);
}
