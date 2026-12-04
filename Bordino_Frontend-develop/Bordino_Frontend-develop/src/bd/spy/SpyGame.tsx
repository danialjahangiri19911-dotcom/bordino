"use client";

import { liquidMarkup, setLiquid } from "../LiquidFill";
import { useEffect, useRef, useState } from "react";

import Link from "next/link";
import { useRouter } from "next/navigation";

import { styleClass, useBdStyle, useResolvedScheme } from "../appearance";
import { askLeave, useBackHandler } from "../back";
import { entryFeeText, useEntryFee } from "../entryFee";
import { fa } from "../format";
import { tagCost } from "../gamePrices";
import { installLucideShim } from "../dowr/lucide";
import { EmptyState, LoadState, R, useRequireLogin } from "../ui";
import { type SpyConfig, useSpyConfig } from "./api";
import "./vendor/spy-ui.css";
import "./spy-app.css";

/** What the design module exposes once its scripts have run (vendor/*.js). */
interface SpyApi {
	mount(root: Element, options?: { storageKey?: string }): { destroy(): void; getState(): { screen: string; phase?: string } };
}
type Globals = { BordinoSpyUI?: SpyApi; SpyEngine?: { categories: unknown[]; words: unknown[] } };

const STORAGE = "bordino-spy-v1";
const LOOKS = ["neon", "neu", "brutal"] as const;

let loading: Promise<SpyApi> | null = null;
/** The design's scripts, once, in their order (engine → interface). */
function loadModule(): Promise<SpyApi> {
	installLucideShim();
	loading ??= (async () => {
		// (classic scripts that set globals, not ES modules: imported for their effect only)
		// @ts-expect-error -- vendored script, no module shape
		await import("./vendor/spy-engine.js");
		// @ts-expect-error -- vendored script, no module shape
		await import("./vendor/spy-ui.js");
		return (globalThis as Globals).BordinoSpyUI as SpyApi;
	})();
	return loading;
}

/**
 * The server's topics and words in the module's shapes. The module writes a topic's name into its
 * markup as it is (its words it escapes itself): the name arrives here escaped, the id and icon kept to
 * slug letters and unique.
 */
const escapeHtml = (s: string) => s.replace(/[&<>"'`]/g, (c) => `&#${c.charCodeAt(0)};`);
const SLUG = /^[A-Za-z0-9_-]{1,40}$/;
function bankFrom(cfg: SpyConfig) {
	const used = new Set<string>();
	const ids = new Map<string, string>();
	const categories = cfg.categories.map((c, i) => {
		let id = SLUG.test(c.id) && !used.has(c.id) ? c.id : `t${i}`;
		while (used.has(id)) id += "_";
		used.add(id);
		ids.set(c.id, id);
		return [id, escapeHtml(String(c.label ?? "")), SLUG.test(c.icon) ? c.icon : "folder", "", ""];
	});
	const words = cfg.words
		.filter((w) => ids.has(w.category))
		.map((w) => ({ id: w.id, text: w.text, related: w.related || "", category: ids.get(w.category), difficulty: w.difficulty, age: w.age, pack: "sample" }));
	return { categories, words };
}

/** Whether a new game may start: Bordino's switch is on and there are words to draw. */
const playable = (cfg: SpyConfig | undefined) => !!cfg && cfg.enabled && cfg.words.length > 0;
/** How old the settings may be when a new game starts (older: asked again first). */
const FRESH_MS = 30_000;

/** Whether the device can still save the game (a full storage would lose the round on leaving). */
function canSave(): boolean {
	try {
		localStorage.setItem("bordino-spy-probe", "1");
		localStorage.removeItem("bordino-spy-probe");
		return true;
	} catch {
		return false;
	}
}

/** «·» beside Persian digits reads as a zero («توزیع محرمانه · ۲ از ۶» looks like «۰ ۲ از ۶»): the
 * design's separators become the Persian comma (text only; the module's markup is untouched). */
function persianSeparators(root: HTMLElement) {
	const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
	for (let node = walker.nextNode(); node; node = walker.nextNode()) {
		const text = node.nodeValue ?? "";
		if (text.includes("·")) node.nodeValue = text.replace(/\s*·\s*/g, "، ");
	}
}

/** The app's style is the game's look (the module's own theme setting is hidden in the app). */
function applyLook(root: HTMLElement, look: string) {
	if (root.classList.contains(`sp-${look}`)) return;
	for (const l of LOOKS) root.classList.remove(`sp-${l}`);
	root.classList.add(`sp-${look}`);
}

/** The module keeps its preferences on the device: it starts in the app's look. Saved own words
 * whose topic carries markup characters (from an imported file) are cleaned on the way in. */
function storeLook(look: string) {
	try {
		const saved = JSON.parse(localStorage.getItem(STORAGE) || "null");
		if (saved && typeof saved === "object") {
			saved.prefs = { ...(saved.prefs || {}), theme: look };
			if (Array.isArray(saved.custom)) {
				saved.custom = saved.custom.map((w: { category?: unknown }) =>
					typeof w?.category === "string" ? { ...w, category: w.category.replace(/[<>"'`&]/g, "") } : w,
				);
			}
			localStorage.setItem(STORAGE, JSON.stringify(saved));
		}
	} catch {
		// (storage blocked or unreadable: the module starts in its default look, fixed after its first render)
	}
}

export default function SpyGame() {
	const allowed = useRequireLogin();
	const style = useBdStyle();
	const scheme = useResolvedScheme();
	const router = useRouter();
	const config = useSpyConfig();
	const cfg = config.data?.result;
	const host = useRef<HTMLDivElement>(null);
	const game = useRef<ReturnType<SpyApi["mount"]> | null>(null);
	const observer = useRef<MutationObserver | null>(null);
	const leaveRef = useRef<() => void>(() => undefined);
	const [failed, setFailed] = useState<string | null>(null);
	const look = (LOOKS as readonly string[]).includes(style) ? style : "neon";
	const lookRef = useRef(look);
	lookRef.current = look;
	const canPlay = playable(cfg);
	// The latest settings and a way to ask for them now (a new game checks the switch first).
	const cfgRef = useRef(cfg);
	cfgRef.current = cfg;
	const refetchRef = useRef(config.refetch);
	refetchRef.current = config.refetch;
	const [mounted, setMounted] = useState(false);
	// The optional players page open as a box over the rules (Back closes it first).
	const [sheetOpen, setSheetOpen] = useState(false);
	const closeSheet = useRef<() => void>(() => undefined);
	// The entry fee: a new game («شروع») and each new round («دور بعد؛ کارت‌های تازه», a fresh secret
	// word) are charged once; resuming a saved game («ادامهٔ بازی») and moves inside a round are free.
	const entry = useEntryFee("spy", router.push);
	const entryRef = useRef(entry);
	entryRef.current = entry;

	useEffect(() => {
		document.title = "جاسوس | بردینو";
	}, []);

	// Mount once, when the game may first be played (a later config or style changes the same game).
	useEffect(() => {
		if (!allowed || !canPlay || game.current || !cfg) return undefined;
		let cancelled = false;
		loadModule()
			.then((api) => {
				if (cancelled || !host.current || game.current) return;
				const engine = (globalThis as Globals).SpyEngine;
				if (engine) Object.assign(engine, bankFrom(cfg));
				storeLook(lookRef.current);
				const root = document.createElement("div");
				host.current.replaceChildren(root);
				// A NEW game (its «start») first makes sure Bordino has not switched the game off since the page
				// opened: settings older than a moment are asked for again. (A round under way goes on.)
				let checkedAt = Date.now();
				let passing = false;
				root.addEventListener(
					"click",
					(e) => {
						const start = (e.target as Element | null)?.closest?.('[data-a="start"]') as HTMLElement | null;
						if (!start || passing) return;
						if (Date.now() - checkedAt < FRESH_MS && playable(cfgRef.current)) return;
						e.stopPropagation();
						e.preventDefault();
						void refetchRef.current().then((r) => {
							// Only a fresh answer counts: a failed refresh keeps the old cached one, which proves
							// nothing about the switch (the game is then not started; the next tap asks again).
							const fresh = r.isError ? undefined : r.data?.data?.result; // (refetch gives the response still wrapped)
							if (!playable(fresh) || !fresh) return; // (the notice above says why)
							checkedAt = Date.now();
							// The new bank reaches the engine before this game is dealt (React's own update of it
							// comes a render later).
							const engine = (globalThis as Globals).SpyEngine;
							if (engine) Object.assign(engine, bankFrom(fresh));
							passing = true;
							start.click();
							passing = false;
						});
					},
					true,
				);
				// After the switch check above (its own re-click comes through here): the charge, then the start.
				// A paid start the module did not begin is a credit for the next one: never paid twice.
				let paidStart = false;
				let feePassing = false;
				root.addEventListener(
					"click",
					(e) => {
						const button = (e.target as Element | null)?.closest?.('[data-a="start"], [data-a="next-round"]') as HTMLButtonElement | null;
						if (!button || e.defaultPrevented || feePassing || button.disabled) return;
						const isStart = button.dataset.a === "start";
						if (isStart && paidStart) {
							window.setTimeout(() => {
								if (game.current?.getState().screen === "game") paidStart = false;
							}, 0);
							return;
						}
						e.stopImmediatePropagation();
						e.preventDefault();
						void entryRef.current.start(() => {
							if (isStart && (entryRef.current.fee ?? 0) > 0) paidStart = true;
							feePassing = true;
							try {
								button.click();
							} finally {
								feePassing = false;
							}
							if (isStart && game.current?.getState().screen === "game") paidStart = false;
						});
					},
					true,
				);
				game.current = api.mount(root, { storageKey: STORAGE });
				setMounted(true);
				// Fewer taps to a game (the owner, 2026-12-03): «شروع عملیات» goes straight to «قواعد را تو بچین.»
				// with the players as they are (six by default, or last time's). «جمعِ امشب کیان؟» is an optional
				// button low on that page; it opens the module's players page as a raised box over a still copy
				// of the rules (✕, or its own «ادامه» / «رد کردن», come back).
				let toRules = false;
				// One tap after seeing the card (the owner, 2026-12-04): «پنهان کردن کارت و تحویل به نفر بعد» hides it
				// and hands the phone on; no «دوباره ببین» in between (the module's hide → handoff, pressed for them).
				let handOver = false;
				let sheetBg: HTMLElement | null = null;
				const playersCount = () => {
					try {
						return (JSON.parse(localStorage.getItem(STORAGE) || "null")?.players?.length as number | undefined) ?? 6;
					} catch {
						return 6;
					}
				};
				root.addEventListener(
					"click",
					(e) => {
						const el = (e.target as Element | null)?.closest?.("button[data-a]") as HTMLElement | null;
						if (!el) return;
						if (el.dataset.a === "new" || el.dataset.a === "discard") toRules = true;
						else if (el.dataset.a === "hide-card") handOver = true;
						else if (el.dataset.a === "players" && root.querySelector('[data-a="start-confirm"]')) {
							toRules = false;
							// the rules page as it is now, still and out of reach, behind the box
							sheetBg?.remove();
							sheetBg = document.createElement("div");
							sheetBg.className = `${root.className} spy-sheet-bg`;
							sheetBg.setAttribute("aria-hidden", "true");
							sheetBg.inert = true;
							sheetBg.innerHTML = root.querySelector(".sp-shell")?.innerHTML ?? "";
							root.before(sheetBg);
						}
					},
					true,
				);
				closeSheet.current = () => root.querySelector<HTMLElement>('[data-a="rules"]')?.click();
				const polish = () => {
					applyLook(root, lookRef.current);
					const hide = root.querySelector<HTMLElement>('[data-a="hide-card"]');
					if (hide && !hide.dataset.bdLabel) {
						hide.dataset.bdLabel = "1";
						const text = [...hide.childNodes].reverse().find((n) => n.nodeType === Node.TEXT_NODE && n.textContent?.trim());
						if (text) text.textContent = " پنهان کردن کارت و تحویل به نفر بعد";
					}
					const handoff = root.querySelector<HTMLElement>('[data-a="handoff"]');
					if (handoff) {
						// the card already seen: no «دوباره ببین»
						root.querySelectorAll<HTMLElement>('[data-a="reveal"]').forEach((b) => (b.hidden = true));
						if (handOver) {
							handOver = false;
							// (after the module's 250 ms double-tap guard)
							window.setTimeout(() => root.querySelector<HTMLElement>('[data-a="handoff"]')?.click(), 260);
						}
					}
					const eyebrow = root.querySelector<HTMLElement>(".sp-heading .sp-eyebrow");
					const onPlayers = !!root.querySelector('[data-a="skip-players"]');
					const onRules = !!root.querySelector('[data-a="start-confirm"]');
					if (onPlayers && toRules) {
						toRules = false;
						root.querySelector<HTMLElement>('[data-a="skip-players"]')?.click();
						return;
					}
					if (onRules) toRules = false;
					// the players box
					const sheet = onPlayers && !!sheetBg;
					root.classList.toggle("spy-sheet-mode", sheet);
					setSheetOpen(sheet);
					if (!onPlayers && sheetBg) {
						sheetBg.remove();
						sheetBg = null;
					}
					if (sheet) {
						const main = root.querySelector(".sp-main");
						if (main && !main.querySelector(".spy-sheet-close")) {
							const close = document.createElement("button");
							close.type = "button";
							close.dataset.a = "rules";
							close.className = "spy-sheet-close";
							close.setAttribute("aria-label", "بستن");
							close.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>';
							main.prepend(close);
						}
					}
					if (eyebrow && onPlayers && eyebrow.textContent !== "اختیاری") eyebrow.textContent = "اختیاری";
					if (eyebrow && onRules && eyebrow.textContent !== "یک قدم تا شروع") eyebrow.textContent = "یک قدم تا شروع";
					const startButton = root.querySelector<HTMLElement>('[data-a="start-confirm"]');
					// (the module's own «ویرایش بازیکنان» on this page: the button above replaces it)
					if (onRules) root.querySelectorAll<HTMLElement>('[data-a="players"]:not(.spy-players-link)').forEach((b) => (b.hidden = true));
					if (onRules && startButton && !root.querySelector(".spy-players-link")) {
						const link = document.createElement("button");
						link.type = "button";
						link.dataset.a = "players";
						link.className = "sp-secondary spy-players-link";
						link.innerHTML = `<span><strong>جمعِ امشب کیان؟</strong><small>${fa(playersCount())} بازیکن · اسم و تعداد (اختیاری)</small></span>`;
						startButton.before(link);
					}
					// The round's timer: the time as a liquid rising from the bottom inside its ring (the owner's
					// «Liquid Fill», 2026-11-30), levelled by the module's own progress ring.
					const timer = root.querySelector<HTMLElement>(".sp-timer");
					if (timer) {
						if (!timer.querySelector(".bd-liquid")) {
							timer.classList.add("bd-liquid-host");
							// (at the END: the module updates «the first svg in .sp-timer» each second — its ring)
							timer.insertAdjacentHTML("beforeend", liquidMarkup());
						}
						// the ring's dash offset is the share of the time gone (0…100), updated every frame
						const ring = timer.querySelector<SVGElement>(".sp-progress");
						const gone = Number.parseFloat(ring?.style.strokeDashoffset ?? "");
						const liquid = timer.querySelector<HTMLElement>(".bd-liquid");
						if (liquid && Number.isFinite(gone)) setLiquid(liquid, gone / 100);
					}
					// The fee under the home screen's introduction (one note; it follows the server's price).
					const fee = entryRef.current.fee;
					const hero = root.querySelector(".sp-hero");
					let note = root.querySelector<HTMLElement>(".spy-fee-note");
					if (hero && fee) {
						if (!note) {
							note = document.createElement("p");
							note.className = "spy-fee-note bd-fee-note";
							hero.after(note);
						}
						if (note.textContent !== entryFeeText(fee)) note.textContent = entryFeeText(fee);
					} else if (note && (!fee || !hero)) note.remove();
					// The start buttons repeat the exact cost (product review 2026-11-26).
					root.querySelectorAll('[data-a="start"], [data-a="next-round"]').forEach((b) => tagCost(b, fee));
					persianSeparators(root);
					// The design's note «this design version has N sample word pairs» is about the
					// prototype, not the app (whose bank Bordino keeps growing): not shown.
					for (const note of root.querySelectorAll<HTMLElement>(".sp-notice")) {
						if (!note.hidden && note.textContent?.includes("نسخهٔ طراحی")) note.hidden = true;
					}
					// …nor its footer label «نمونهٔ تعاملی رابط» (interactive prototype).
					for (const label of root.querySelectorAll<HTMLElement>(".sp-footer > *")) {
						if (!label.hidden && label.textContent?.includes("نمونهٔ تعاملی")) label.hidden = true;
					}
					// The app's exit, beside the module's own sound and settings buttons.
					const tools = root.querySelector(".sp-tools");
					if (tools && !tools.querySelector(".spy-exit")) {
						const exit = document.createElement("button");
						exit.type = "button";
						exit.className = "sp-icon spy-exit";
						exit.setAttribute("aria-label", "خروج از بازی");
						exit.innerHTML = '<i data-lucide="arrow-left" aria-hidden="true"></i>';
						exit.addEventListener("click", () => leaveRef.current());
						tools.appendChild(exit);
						(globalThis as { lucide?: { createIcons?: () => void } }).lucide?.createIcons?.();
					}
					// The guide, as in the other games' headers (the module opens it from any screen).
					if (tools && !tools.querySelector(".spy-info")) {
						const info = document.createElement("button");
						info.type = "button";
						info.className = "sp-icon spy-info";
						info.dataset.a = "tutorial";
						info.setAttribute("aria-label", "راهنمای بازی");
						info.innerHTML = '<i data-lucide="circle-help" aria-hidden="true"></i>';
						const exit = tools.querySelector(".spy-exit");
						if (exit) tools.insertBefore(info, exit);
						else tools.appendChild(info);
						(globalThis as { lucide?: { createIcons?: () => void } }).lucide?.createIcons?.();
					}
					// One arrow at a time: on the game's own inner screens its «back to the game's home»
					// arrow; on its home, the app's exit.
					const exitButton = root.querySelector<HTMLElement>(".spy-exit");
					const inner = !!root.querySelector(".sp-header-back");
					if (exitButton && exitButton.hidden !== inner) exitButton.hidden = inner;
				};
				polish();
				// (the clock re-renders often: one pass per frame at most)
				let queued = false;
				observer.current = new MutationObserver(() => {
					if (queued) return;
					queued = true;
					requestAnimationFrame(() => {
						queued = false;
						polish();
					});
				});
				observer.current.observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ["class"] });
			})
			.catch(() => setFailed("بارگذاری بازی نشد؛ صفحه را دوباره باز کن."));
		return () => {
			cancelled = true;
		};
	}, [allowed, canPlay, cfg]);

	// A newer word bank (Bordino edited it): the next round draws from it.
	useEffect(() => {
		const engine = (globalThis as Globals).SpyEngine;
		if (cfg && game.current && engine && cfg.words.length) Object.assign(engine, bankFrom(cfg));
	}, [cfg]);

	// The app's style changes while the page is open: the same game, another look.
	useEffect(() => {
		const root = host.current?.querySelector<HTMLElement>(".sp");
		if (root) applyLook(root, look);
		storeLook(look);
	}, [look]);

	// Leaving the page ends the module (its timers, sound and listeners); its game stays saved.
	useEffect(
		() => () => {
			observer.current?.disconnect();
			game.current?.destroy();
			game.current = null;
		},
		[],
	);

	// Back / exit: on one of the game's inner screens, first to the game's own home (its «back home»
	// pauses and keeps a round under way: card hidden, time stopped); from its home, back to the games.
	// Leaving the game itself: at once when no game is under way; with one, it is saved on this device
	// (product review 2026-11-26: say what happens to it and to the coins already spent).
	const leave = () => {
		const back = host.current?.querySelector<HTMLButtonElement>('.sp-header-back[data-a="home-confirm"]');
		if (back && game.current?.getState().screen !== "home") {
			back.click();
			return;
		}
		const go = () => router.push(R.games);
		// The device cannot save (its storage is full): leaving would lose the game, so it asks.
		if (game.current && !canSave()) {
			askLeave(
				{ title: "بازی ذخیره نمی‌شود", text: "حافظهٔ این دستگاه پر است؛ با خروج، بازی فعلی از دست می‌رود.", yes: "خروج", no: "ماندن" },
				go,
				() => undefined,
			);
			return;
		}
		if (!game.current?.getState().phase) {
			go();
			return;
		}
		askLeave(
			{
				title: "از جاسوس خارج می‌شوی؟",
				text: "بازی روی همین دستگاه ذخیره می‌شود؛ با «ادامهٔ بازی» از همین‌جا ادامه می‌دهی و ورودی دوباره کم نمی‌شود.",
				yes: "خروج",
				no: "ادامهٔ بازی",
			},
			go,
		);
	};
	leaveRef.current = leave;
	useBackHandler(true, () => (sheetOpen ? closeSheet.current() : leave()));

	if (!allowed) return null;
	return (
		<div className={`spy-page spy-${look}`} data-scheme={scheme}>
			{config.isLoading || config.error ? (
				<div className={`bd-product spy-bar ${styleClass(style)}`}>
					<LoadState loading={config.isLoading} error={config.error} onRetry={config.refetch} />
				</div>
			) : null}
			{cfg && !canPlay ? (
				<div className={`bd-product spy-bar ${styleClass(style)}`}>
					<EmptyState
						icon="shield"
						title="جاسوس فعلاً در دسترس نیست"
						text="به‌زودی دوباره باز می‌شود؛ تا آن موقع بازی‌های دیگر گیمنت را امتحان کن."
						action={
							<Link className="bd-action" href={R.games}>
								گیمنت
							</Link>
						}
					/>
				</div>
			) : null}
			{failed ? (
				<div className={`bd-product spy-bar ${styleClass(style)}`}>
					<EmptyState icon="triangle-alert" title="بازی باز نشد" text={failed} />
				</div>
			) : null}
			{/* The design's own game (kept outside .bd-product: the app's element styles never reach it). */}
			{/* Once a game is on screen it stays (a round under way is never hidden mid-play); only a new
			    game is refused while the switch is off. */}
			<div ref={host} className="spy-host" hidden={!!cfg && !canPlay && !mounted} />
		</div>
	);
}
