"use client";

import { type CSSProperties, type ReactNode, useEffect, useRef, useState } from "react";

import Icon from "../Icon";
import { fa } from "../format";
import { useBdStyle } from "../appearance";
import { useBackHandler } from "../back";
import { TAROT_CARDS, TAROT_INTENTS, type TarotCardInfo, type TarotIntent } from "../tarotDeck";
import { AppShell, Art, LoadState, Panel } from "../ui";

import useGetFortuneReading from "@/api/entertainment/hooks/useGetFortuneReading";
import { type FortuneReadingData, parseHafezResult } from "@/api/entertainment/types/fortuneReadingType";

export function Hafez() {
	const { fortune, loading, error, fetchFortune } = useGetFortuneReading();
	// The last fortune stays on screen while «یک فال دیگر» fetches the next one (the hook clears it).
	const [kept, setKept] = useState<FortuneReadingData | null>(null);
	useEffect(() => {
		if (!fortune) return;
		setKept(fortune);
		window.scrollTo({ top: 0 });
	}, [fortune]);
	const shown = fortune ?? (loading || error ? kept : null);
	const poem = shown ? parseHafezResult(shown.result) : null;
	const again = (
		<button type="button" className="bd-action" disabled={loading} onClick={() => void fetchFortune()}>
			{loading ? "در حال باز کردن دیوان…" : shown ? "یک فال دیگر" : "گرفتن فال"}
		</button>
	);
	const failed = error ? <LoadState error onRetry={() => void fetchFortune()} errorText="فال باز نشد؛ اتصال را بررسی کن." /> : null;
	// After a fortune (the owner, 2026-12-02): only the fortune itself — the poem, its interpretation and
	// the recitation — and «یک فال دیگر»; the book, the title and the intro are gone.
	if (poem && shown) {
		return (
			<AppShell nav="games" title="فال حافظ">
				<section className="bd-panel rt-panel rt-fortune-only">
					<div className="rt-fortune-result" aria-live="polite">
						<h3>{shown.question}</h3>
						<div className="bd-poem">
							{poem.rightCol.map((line, i) => (
								<p key={i}>
									<span>{line}</span>
									{poem.leftCol[i] ? <span>{poem.leftCol[i]}</span> : null}
								</p>
							))}
						</div>
						{poem.interpretation ? (
							<>
								<h3>تعبیر</h3>
								<p className="rt-fortune-meaning">{poem.interpretation}</p>
							</>
						) : null}
						{shown.audio_url ? (
							<audio controls preload="none" src={shown.audio_url} className="bd-audio">
								<track kind="captions" />
							</audio>
						) : null}
					</div>
					{failed}
					<div className="rt-fortune-again">{again}</div>
				</section>
			</AppShell>
		);
	}
	return (
		<AppShell nav="games" title="فال حافظ">
			<div className="rt-game-layout">
				<div className="rt-book bi-literary">
					<Art name="hafez" />
					<strong>دیوان حافظ</strong>
					<small>چند لحظه برای آرامش</small>
				</div>
				<Panel title="فال امروز تو">
					{/* the traditional words before opening the Divan (the owner, 2026-12-03) */}
					<blockquote className="rt-hafez-oath">
						ای حافظ شیرازی، تو محرم هر رازی؛ تو را به خدا و به شاخه نباتت قسم می‌دهم که هر چه صلاح و مصلحت می‌بینی برایم آشکار و آرزوی مرا برآورده سازی.
					</blockquote>
					<p>نیت کن و دکمهٔ زیر را بزن؛ یک غزل از دیوان حافظ برایت باز می‌شود.</p>
					{again}
					{failed}
				</Panel>
			</div>
		</AppShell>
	);
}

type Spread = 3 | 5;
/** The positions, in the order the cards are picked (the handoff). */
const LAYOUTS: Record<Spread, [string, string][]> = {
	3: [
		["زمینه", "در شکل‌گیری موقعیت"],
		["اکنون", "در وضعیت کنونی"],
		["گام بعد", "در انتخاب قدم بعدی"],
	],
	5: [
		["وضعیت فعلی", "در شناخت وضعیت کنونی"],
		["مانع", "در شناخت مانع"],
		["منبع کمک", "در یافتن عامل حمایت‌کننده"],
		["اقدام", "در انتخاب اقدام عملی"],
		["مسیر محتمل", "در بررسی مسیر احتمالی اگر الگوها ادامه یابند"],
	],
};
const SPREAD_TEXT: Record<Spread, [string, string]> = {
	3: ["فال سه‌کارتی", "زمینه، اکنون و گام بعد"],
	5: ["فال پنج‌کارتی", "وضعیت، مانع، کمک، اقدام و مسیر محتمل"],
};
const TAROT_NOTE = "این خوانشِ نمادین برای سرگرمی و تأمل است. نتیجهٔ قطعی یا ذهن و رفتار دیگران را پیش‌بینی نمی‌کند.";
const TAROT_LOOK: Record<string, string> = { neu: "neu", brutal: "brutal", neon: "neon" };
type Reading = Record<string, [string, string, string]>;

/** A fair random integer in [0, n), from the device's secure random source. */
function randomInt(n: number) {
	const buf = new Uint32Array(1);
	const limit = Math.floor(0x1_0000_0000 / n) * n;
	do crypto.getRandomValues(buf);
	while (buf[0] >= limit);
	return buf[0] % n;
}
/** A new order for the cards (Fisher–Yates), once at the start of every hand. */
function shuffled<T>(items: T[]) {
	const out = [...items];
	for (let i = out.length - 1; i > 0; i--) {
		const j = randomInt(i + 1);
		[out[i], out[j]] = [out[j], out[i]];
	}
	return out;
}

/** An intention's readings (one small file each), fetched once and kept for the visit. */
const readingCache = new Map<string, Promise<Reading>>();
function loadReading(intent: string) {
	let p = readingCache.get(intent);
	if (!p) {
		p = fetch(`/bd/tarot/readings/${intent}.json`).then((r) => {
			if (!r.ok) throw new Error(String(r.status));
			return r.json() as Promise<Reading>;
		});
		p.catch(() => readingCache.delete(intent));
		readingCache.set(intent, p);
	}
	return p;
}

/**
 * Tarot (the owner's handoff, 2026-12-03): 1) three or five cards; 2) the intention («فال عمومی» first,
 * then 20 by topic); 3) the 78-card deck face down, shuffled once per hand — picks are numbered, a tap
 * on a picked card un-picks it, the last pick opens the reading (or «انتخاب تصادفی» picks them all);
 * 4) each card in pick order with its picture (for the look), position and the three texts for the
 * intention, the intention's short action once at the top. Before the reading nothing on a card
 * (name, picture, id) is in the page.
 */
export function Tarot() {
	const look = TAROT_LOOK[useBdStyle()] ?? "neu";
	const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
	const [count, setCount] = useState<Spread>(3);
	const [intent, setIntent] = useState<TarotIntent | null>(null);
	const [deck, setDeck] = useState<TarotCardInfo[]>([]);
	const [picked, setPicked] = useState<number[]>([]);
	const [reading, setReading] = useState<Reading | null>(null);
	const [readingError, setReadingError] = useState(false);
	const done = useRef(false);
	const heading = useRef<HTMLHeadingElement>(null);
	const go = (next: 1 | 2 | 3 | 4) => {
		setStep(next);
		window.scrollTo({ top: 0 });
	};
	useEffect(() => {
		heading.current?.focus({ preventScroll: true });
	}, [step]);
	useBackHandler(step > 1, () => go(step === 4 ? 1 : ((step - 1) as 1 | 2 | 3)));
	const newHand = () => {
		setDeck(shuffled(TAROT_CARDS));
		setPicked([]);
		done.current = false;
	};
	const fetchReading = (id: string) => {
		setReadingError(false);
		loadReading(id).then(
			(r) => setReading(r),
			() => setReadingError(true),
		);
	};
	const chooseIntent = (it: TarotIntent) => {
		setIntent(it);
		setReading(null);
		fetchReading(it.id);
		newHand();
		go(3);
	};
	const pick = (i: number) => {
		if (done.current) return; // (a quick extra tap after the last card: nothing)
		const at = picked.indexOf(i);
		if (at >= 0) return setPicked(picked.filter((x) => x !== i));
		const next = [...picked, i];
		setPicked(next);
		if (next.length === count) {
			done.current = true;
			go(4);
		}
	};
	const pickRandom = () => {
		if (done.current) return;
		const free = deck.map((_, i) => i);
		const chosen: number[] = [];
		while (chosen.length < count && free.length) chosen.push(free.splice(randomInt(free.length), 1)[0]);
		setPicked(chosen);
		done.current = true;
		go(4);
	};
	const stepLine = <p className="rt-tarot-step">مرحلهٔ {fa(step)} از ۴</p>;
	const note = <p className="rt-tarot-note">{TAROT_NOTE}</p>;
	const groups = TAROT_INTENTS.slice(1).reduce<[string, TarotIntent[]][]>((acc, it) => {
		const last = acc[acc.length - 1];
		if (last && last[0] === it.group) last[1].push(it);
		else acc.push([it.group, [it]]);
		return acc;
	}, []);

	let body: ReactNode;
	if (step === 1) {
		body = (
			<>
				{stepLine}
				<h3 ref={heading} tabIndex={-1}>
					چند کارت می‌خواهی؟
				</h3>
				<div className="rt-tarot-spreads">
					{([3, 5] as Spread[]).map((n) => (
						<button
							key={n}
							type="button"
							className="rt-tarot-choice"
							onClick={() => {
								setCount(n);
								go(2);
							}}
						>
							<strong>{SPREAD_TEXT[n][0]}</strong>
							<small>{SPREAD_TEXT[n][1]}</small>
						</button>
					))}
				</div>
				{note}
			</>
		);
	} else if (step === 2) {
		const general = TAROT_INTENTS[0];
		body = (
			<>
				{stepLine}
				<h3 ref={heading} tabIndex={-1}>
					نیتت را انتخاب کن
				</h3>
				<button type="button" className="rt-tarot-choice rt-tarot-general" onClick={() => chooseIntent(general)}>
					<strong>{general.title}</strong>
					<small>برای وقتی که سؤال مشخصی نداری</small>
				</button>
				{groups.map(([group, items]) => (
					<section key={group} className="rt-tarot-group">
						<h4>{group}</h4>
						<div className="rt-tarot-intents">
							{items.map((it) => (
								<button key={it.id} type="button" className="rt-tarot-choice" onClick={() => chooseIntent(it)}>
									{it.title}
								</button>
							))}
						</div>
					</section>
				))}
				<button type="button" className="bd-text-btn" onClick={() => go(1)}>
					بازگشت
				</button>
				{note}
			</>
		);
	} else if (step === 3) {
		body = (
			<>
				{stepLine}
				<h3 ref={heading} tabIndex={-1}>
					کارت‌هایت را انتخاب کن
				</h3>
				<p className="rt-tarot-tag">{intent?.title}</p>
				<p className="rt-tarot-count" role="status">
					{fa(picked.length)} از {fa(count)} کارت انتخاب شده
				</p>
				<div className="rt-tarot-actions">
					<button type="button" className="bd-secondary" onClick={() => go(2)}>
						تغییر نیت
					</button>
					<button type="button" className="bd-secondary" onClick={pickRandom}>
						<Icon name="shuffle" /> انتخاب تصادفی
					</button>
				</div>
				<div className="rt-deck">
					{deck.map((_, i) => {
						const at = picked.indexOf(i);
						return (
							<button
								key={i}
								type="button"
								className="rt-deck-card"
								style={{ "--i": Math.min(i, 30), "--tilt": `${((i * 37) % 9) - 4}deg` } as CSSProperties}
								aria-pressed={at >= 0}
								aria-label={`کارت پشت‌ورو ${fa(i + 1)}`}
								onClick={() => pick(i)}
							>
								{at >= 0 ? <b className="rt-deck-badge">{fa(at + 1)}</b> : <Icon name="sparkles" />}
							</button>
						);
					})}
				</div>
				{note}
			</>
		);
	} else {
		const cards = picked.map((i) => deck[i]).filter(Boolean);
		body = (
			<>
				{stepLine}
				<h3 ref={heading} tabIndex={-1}>
					نتیجهٔ فال {fa(count)} کارتی
				</h3>
				<p className="rt-tarot-tag">نیت انتخاب‌شده: {intent?.title}</p>
				<p className="rt-tarot-takeaway">برای شروع: {intent?.action}</p>
				{!reading ? (
					readingError ? (
						<LoadState error onRetry={() => intent && fetchReading(intent.id)} errorText="متن فال آماده نشد؛ دوباره تلاش کن." />
					) : (
						<LoadState loading />
					)
				) : (
					<div className="rt-tarot-results">
						{cards.map((c, i) => {
							const [pos, phrase] = LAYOUTS[count][i];
							const [good, careful, todo] = reading[c.id] ?? ["", "", ""];
							return (
								<article key={c.id} className="rt-fortune-result rt-tarot-card-result" style={{ "--i": i } as CSSProperties}>
									<div className="rt-tarot-card-head">
										<img src={`/bd/tarot/${look}/${c.id}.webp`} alt={c.name} width={480} height={720} decoding="async" />
										<div>
											<span className="rt-tarot-pos">{pos}</span>
											<h4>{c.name}</h4>
											<p>
												{phrase} برای نیت «{intent?.title}».
											</p>
										</div>
									</div>
									<dl>
										<dt className="rt-tarot-good">چه چیزی به نفع توست؟</dt>
										<dd>{good}</dd>
										<dt className="rt-tarot-careful">حواست به چه باشد؟</dt>
										<dd>{careful}</dd>
										<dt className="rt-tarot-todo">چه کار می‌توانی بکنی؟</dt>
										<dd>{todo}</dd>
									</dl>
								</article>
							);
						})}
					</div>
				)}
				<div className="rt-tarot-actions rt-tarot-end">
					<button
						type="button"
						className="bd-action"
						onClick={() => {
							setIntent(null);
							setPicked([]);
							go(1);
						}}
					>
						فال جدید
					</button>
					<button
						type="button"
						className="bd-secondary"
						onClick={() => {
							newHand();
							go(3);
						}}
					>
						کارت‌کشی دوباره با همین نیت
					</button>
				</div>
				{note}
			</>
		);
	}
	return (
		<AppShell nav="games" title="فال تاروت">
			<div className="rt-tarot">{body}</div>
		</AppShell>
	);
}
