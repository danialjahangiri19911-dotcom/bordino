"use client";

import { type CSSProperties, useCallback, useEffect, useState } from "react";

import Icon from "../Icon";
import { fa } from "../format";
import { AppShell, Art, Chips, LoadState, Panel } from "../ui";

import useGetFortuneReading from "@/api/entertainment/hooks/useGetFortuneReading";
import type { TarotCard, TarotReadingResponse, TarotSpread } from "@/api/entertainment/types/tarotType";
import { ENTERTAINMENT_URLS } from "@/api/urls";
import { fetchWithAuth } from "@/libs/http/query";
import useAuthStore from "@/libs/stores/authStore";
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

const POSITIONS: Record<TarotSpread, string[]> = {
	3: ["گذشته", "حال", "آینده"],
	5: ["وضعیت کنونی", "چالش / مانع", "گذشته", "آیندهٔ نزدیک", "نتیجه"],
};

/** A fair random integer in [0, n), from the device's secure random source. */
function randomInt(n: number) {
	const buf = new Uint32Array(1);
	const limit = Math.floor(0x1_0000_0000 / n) * n;
	do crypto.getRandomValues(buf);
	while (buf[0] >= limit);
	return buf[0] % n;
}
/** A new order for the cards (Fisher–Yates): every reading starts from a fresh shuffle. */
function shuffled<T>(items: T[]) {
	const out = [...items];
	for (let i = out.length - 1; i > 0; i--) {
		const j = randomInt(i + 1);
		[out[i], out[j]] = [out[j], out[i]];
	}
	return out;
}

/** The whole existing deck (the server's cards, each once), as the server shuffled it. */
function useTarotDeck() {
	const [deck, setDeck] = useState<TarotCard[] | null>(null);
	const [loading, setLoading] = useState(false);
	const [error, setError] = useState(false);
	const load = useCallback(async () => {
		setLoading(true);
		setError(false);
		try {
			const { accessToken } = useAuthStore.getState();
			const { data } = await fetchWithAuth(`${ENTERTAINMENT_URLS.TAROT}?count=all`, accessToken ? { Authorization: `Bearer ${accessToken}` } : undefined);
			const cards = (data as TarotReadingResponse).result ?? [];
			// (each card once, whatever came back)
			setDeck(cards.filter((c, i) => cards.findIndex((d) => d.order === c.order) === i));
		} catch {
			setError(true);
		} finally {
			setLoading(false);
		}
	}, []);
	return { deck, loading, error, load };
}

/**
 * Tarot (the owner, 2026-12-02): the whole deck lies face down, in a new random order every reading.
 * The player picks 3 or 5 cards (their order = the spread's positions), can change the picks, and
 * confirms — or lets «انتخاب تصادفی» pick and reveal them. Then each card shows with its position,
 * name, symbol and meaning.
 */
export function Tarot() {
	const { deck, loading, error, load } = useTarotDeck();
	const [spread, setSpread] = useState<TarotSpread>(3);
	const [order, setOrder] = useState<TarotCard[]>([]);
	const [picked, setPicked] = useState<number[]>([]);
	const [revealed, setRevealed] = useState(false);
	const [deal, setDeal] = useState(0);
	useEffect(() => {
		void load();
	}, [load]);
	// A new reading: a new shuffle, nothing picked.
	const newReading = useCallback((cards: TarotCard[] | null) => {
		if (!cards?.length) return;
		setOrder(shuffled(cards));
		setPicked([]);
		setRevealed(false);
		setDeal((n) => n + 1);
	}, []);
	useEffect(() => newReading(deck), [deck, newReading]);
	const need = spread;
	const full = picked.length >= need;
	const toggle = (i: number) => {
		if (revealed) return;
		setPicked((p) => (p.includes(i) ? p.filter((x) => x !== i) : p.length >= need ? p : [...p, i]));
	};
	const confirm = () => {
		if (picked.length !== need) return;
		setRevealed(true);
		window.scrollTo({ top: 0, behavior: "smooth" });
	};
	const random = () => {
		const free = order.map((_, i) => i);
		const chosen: number[] = [];
		while (chosen.length < need && free.length) chosen.push(free.splice(randomInt(free.length), 1)[0]);
		setPicked(chosen);
		setRevealed(true);
		window.scrollTo({ top: 0, behavior: "smooth" });
	};
	const cards = picked.map((i) => order[i]).filter(Boolean);

	if (revealed && cards.length === need) {
		return (
			<AppShell nav="games" title="فال تاروت">
				<div className="rt-tarot-stage">
					<div className={`rt-tarot-spread rt-tarot-spread-${need}`}>
						{cards.map((c, i) => (
							<div key={c.order} className="rt-tarot-face" style={{ "--i": i } as CSSProperties}>
								<span className="bd-tarot-symbol" aria-hidden="true">
									{c.symbol}
								</span>
								<strong>{c.name}</strong>
								<small>{POSITIONS[need][i]}</small>
							</div>
						))}
					</div>
					<div className="rt-tarot-reading" aria-live="polite">
						{cards.map((c, i) => (
							<section key={c.order} className="rt-fortune-result rt-tarot-meaning">
								<h3>
									<span className="rt-tarot-pos">
										{fa(i + 1)}. {POSITIONS[need][i]}
									</span>
									<span>
										{c.symbol} {c.name}
									</span>
								</h3>
								<p className="rt-fortune-meaning">{c.interpretation}</p>
							</section>
						))}
					</div>
					<button type="button" className="bd-action" onClick={() => newReading(deck)}>
						فال تازه
					</button>
				</div>
			</AppShell>
		);
	}

	return (
		<AppShell nav="games" title="فال تاروت">
			<div className="rt-tarot-stage">
				<Chips
					label="تعداد کارت"
					value={String(spread) as "3" | "5"}
					onChange={(v) => {
						setSpread(Number(v) as TarotSpread);
						newReading(deck);
					}}
					options={[
						["3", "۳ کارت"],
						["5", "۵ کارت"],
					]}
				/>
				{!deck ? (
					loading || !error ? (
						<LoadState loading />
					) : (
						<LoadState error onRetry={() => void load()} errorText="دستهٔ کارت‌ها آماده نشد؛ دوباره تلاش کن." />
					)
				) : (
					<>
						<p className="rt-tarot-ask" role="status">
							نیت کن و <b>{fa(need)} کارت</b> از دسته انتخاب کن · <b>{fa(picked.length)}</b> از {fa(need)}
						</p>
						<ol className="rt-tarot-slots" aria-label="جایگاه کارت‌ها">
							{POSITIONS[need].map((pos, k) => (
								<li key={pos} className={picked[k] !== undefined ? "rt-slot-on" : ""}>
									{picked[k] !== undefined ? (
										<button type="button" aria-label={`برداشتن کارت ${pos}`} onClick={() => toggle(picked[k])}>
											<Icon name="x" />
										</button>
									) : null}
									<span>{fa(k + 1)}</span>
									<small>{pos}</small>
								</li>
							))}
						</ol>
						<div className="rt-deck" key={deal} aria-label={`دستهٔ ${fa(order.length)} کارتی`}>
							{order.map((c, i) => {
								const at = picked.indexOf(i);
								const on = at >= 0;
								return (
									<button
										key={c.order}
										type="button"
										className="rt-deck-card"
										style={{ "--i": i, "--tilt": `${((c.order * 37 + i * 11) % 9) - 4}deg` } as CSSProperties}
										aria-pressed={on}
										aria-disabled={!on && full}
										aria-label={on ? `کارت ${fa(i + 1)}، انتخاب‌شده برای ${POSITIONS[need][at]}` : `کارت ${fa(i + 1)}`}
										onClick={() => toggle(i)}
									>
										{on ? <b className="rt-deck-badge">{fa(at + 1)}</b> : <Icon name="sparkles" />}
									</button>
								);
							})}
						</div>
						<div className="rt-tarot-actions">
							<button type="button" className="bd-action" disabled={picked.length !== need} onClick={confirm}>
								تأیید انتخاب
							</button>
							<button type="button" className="bd-secondary" onClick={random}>
								<Icon name="shuffle" /> انتخاب تصادفی
							</button>
						</div>
					</>
				)}
			</div>
		</AppShell>
	);
}
