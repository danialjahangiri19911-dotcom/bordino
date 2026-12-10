"use client";

import { type CSSProperties, type KeyboardEvent, useContext, useEffect, useRef, useState } from "react";

import { useRouter } from "next/navigation";

import Icon from "../Icon";
import { gameStyleClass, useBdStyle, useResolvedScheme } from "../appearance";
import GameSettings, { GameSettingsButton } from "../GameSettings";
import { fa } from "../format";
import { withCost } from "../gamePrices";
import { GameBar } from "../autoHide";
import { haptic } from "../haptics";
import { askLeave, useBackHandler } from "../back";
import { EntryFeeNote, askBuyCoins } from "../entryFee";
import { useGamePrices } from "../gamePrices";
import UndoCoinsSheet from "./UndoCoinsSheet";
import { chargeUndo, pendingUndo, undoStatus } from "./paidUndo";
import { useDismissOutside } from "../dismiss";
import { R, useRequireLogin } from "../ui";
import { inertIf } from "./SudokuGame";
import { type Soundtrack, createSoundtrack } from "./soundtrack";
import "./game2048.css";

import useGetPlayCost from "@/api/games/useGetPlayCost";
import { GameContext } from "@/libs/context/2048/GameProvider";
import PersistedGameProvider from "@/libs/context/2048/PersistedGameProvider";
import type { Direction } from "@/libs/games/2048/types";
import { currentUserId } from "@/libs/stores/authStore";

const KEYS: Record<string, Direction> = { ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right", w: "up", s: "down", a: "left", d: "right" };
const digits = (n: number) => n.toLocaleString("fa-IR", { useGrouping: false });
// Per account: another player on this phone keeps their own record.
const bestKey = () => `2048-best-score:${currentUserId()}`;

type Confirm = "" | "reset";
/** How long a merged / new tile keeps its effect class (the jelly is .12 s delay + .6 s). */
const EFFECT_MS = 800;

function View() {
	const game = useContext(GameContext);
	if (!game) throw new Error("2048 view needs its GameProvider");
	const { push } = useRouter();
	const scheme = useResolvedScheme();
	const bdStyle = useBdStyle();
	const { data: costData, refetch: refetchCost } = useGetPlayCost({ gameName: "game_2048" });
	const [confirm, setConfirm] = useState<Confirm>("");
	const [help, setHelp] = useState(false);
	const [sound, setSound] = useState(true);
	const [showSettings, setShowSettings] = useState(false);
	const [hidden, setHidden] = useState(false);
	const [best, setBest] = useState(0);
	const [gain, setGain] = useState(0);
	const [problem, setProblem] = useState<string | null>(null);
	const music = useRef<Soundtrack | null>(null);
	const interacted = useRef(false);
	const press = useRef<{ x: number; y: number; id: number } | null>(null);
	const boardRef = useRef<HTMLButtonElement>(null);
	const dialogRef = useRef<HTMLDivElement>(null);
	const lastScore = useRef(game.score);
	const seen = useRef<Map<string, number>>(new Map());
	const flags = useRef<{ board: unknown; pop: Map<number | string, number>; spawn: Map<number | string, number> }>({ board: null, pop: new Map(), spawn: new Map() });

	const playCost = costData?.result?.play_cost;
	// The paid undo (2026-11-30 pricing): its price from the server's configuration (null until known).
	const undoPrice = useGamePrices().data?.result?.games?.game_2048?.undo_cost ?? null;
	const [undoBusy, setUndoBusy] = useState(false);
	// (2026-12-10, the owner: the undo button blinked on every move) while a move is still being saved
	// the button keeps its look; a tap then waits for the save and undoes right after it.
	const [undoQueued, setUndoQueued] = useState(false);
	const [undoNote, setUndoNote] = useState<string | null>(null);
	const [coinsSheet, setCoinsSheet] = useState(false);
	// An undo whose answer is not settled yet (kept per account): no move until it is.
	const [pending, setPending] = useState<string | null>(null);
	const gameRef = useRef(game);
	gameRef.current = game;
	const points = costData?.result?.current_amount;
	const playing = !game.needsStart && game.status === "ongoing";
	// Android Back: closes the open question, asks «از بازی خارج شوی؟» mid-game, else leaves (as the
	// header's exit button does).
	// A charge on its way holds Back: leaving now would lose the game being paid for.
	// Leaving mid-game: the shared question (every game asks it the same way).
	const askExit = () =>
		askLeave(
			{
				title: "از بازی خارج می‌شوی؟",
				text: "بازی روی همین دستگاه نگه داشته می‌شود؛ هر وقت برگردی از همین صفحه ادامه می‌دهی و ورودی دوباره کم نمی‌شود.",
				yes: "خروج",
				no: "ادامهٔ بازی",
			},
			() => {
				music.current?.stop();
				push(R.games);
			},
		);
	// Nothing at stake (no game running): leave at once (product review 2026-11-26, the owner's choice).
	const quit = () => {
		music.current?.stop();
		push(R.games);
	};
	useBackHandler(true, () => (game.isCharging ? undefined : confirm ? setConfirm("") : playing ? askExit() : quit()));
	// Game over (the owner, 2026-11-29): the board shakes with a red edge and the phone buzzes, as a
	// wrong sign-in code does; «این دور تمام شد» comes after the shake. A game that was already over when
	// the page opened shows it at once.
	// Decided in the same render as the losing move (an effect ran a frame late: the dialog flashed first).
	const lastStatus = useRef(game.status);
	const lostAt = useRef(0);
	if (lastStatus.current !== game.status) {
		// (only a loss played here: a saved game that loads in already over is not "just lost")
		if (lastStatus.current === "ongoing" && game.status === "lost" && !game.needsStart && interacted.current) lostAt.current = Date.now();
		lastStatus.current = game.status;
	}
	const endMs = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ? 500 : 950;
	const endFx = Date.now() - lostAt.current < endMs;
	const [, redraw] = useState(0);
	useEffect(() => {
		if (!endFx) return undefined;
		haptic("error");
		const t = window.setTimeout(() => redraw((n) => n + 1), Math.max(0, endMs - (Date.now() - lostAt.current)));
		return () => window.clearTimeout(t);
	}, [endFx, endMs]);
	const modal: "" | "ready" | "win" | "lost" | Confirm =
		confirm || (game.needsStart ? "ready" : game.status === "won" ? "win" : game.status === "lost" && !endFx ? "lost" : "");
	// A tap outside a question answers «stay» (its second button); start, win and loss need a choice.
	useDismissOutside(!!confirm, dialogRef, () => setConfirm(""));
	// The top bar is out of the way while playing (GameBar: handle / pull at the top).
	const barPlaying = playing && !modal;

	useEffect(() => {
		music.current = createSoundtrack();
		const onVisible = () => setHidden(document.hidden);
		document.addEventListener("visibilitychange", onVisible);
		return () => {
			document.removeEventListener("visibilitychange", onVisible);
			music.current?.destroy();
		};
	}, []);
	// No background music (the owner, 2026-12-02): only the merge sound below plays.

	// The record stays on this device, per account (as before).
	useEffect(() => {
		const stored = Number(localStorage.getItem(bestKey()) || 0);
		const next = Math.max(stored, game.score || 0);
		if (next !== stored) localStorage.setItem(bestKey(), String(next));
		setBest(next);
	}, [game.score]);
	// «+۱۲» over the score after a merge, and the merge sound.
	useEffect(() => {
		const delta = game.score - lastScore.current;
		lastScore.current = game.score;
		if (delta > 0) {
			setGain(delta);
			if (sound && !hidden) music.current?.effect();
		}
	}, [game.score, sound, hidden]);
	useEffect(() => {
		if (modal) dialogRef.current?.querySelector<HTMLButtonElement>("button:not(:disabled)")?.focus({ preventScroll: true });
		else boardRef.current?.focus({ preventScroll: true });
	}, [modal]);

	/** Charged on the server first (the provider runs one start at a time), then a new board. */
	const start = async () => {
		interacted.current = true;
		setProblem(null);
		// Not enough coins for a new game: «خرید سکه» (nothing is charged, the board stays as it is).
		const now = (await refetchCost()).data?.data?.result; // (refetch gives the response still wrapped)
		if (now && now.play_cost && Number(now.current_amount) < now.play_cost) {
			askBuyCoins(push, now.play_cost, Number(now.current_amount));
			return;
		}
		if (await game.startPaidGame()) {
			void refetchCost();
			setConfirm("");
		} else setProblem("بازی شروع نشد؛ موجودی سکه یا اتصال را بررسی کن.");
	};
	const move = (dir: Direction) => {
		if (!playing || modal || pending || undoBusy) return;
		interacted.current = true;
		game.move(dir);
	};
	// Undo, then the keyboard is the board's again (playtest 2026-11-27: the undo button disables
	// itself once there is nothing left to undo, the focus fell to the page, and the next arrow did nothing).
	const focusBoard = () => requestAnimationFrame(() => boardRef.current?.focus({ preventScroll: true }));
	const user = currentUserId() ?? "guest";
	/** Steps back from the entry `key` — only if it is still the one on screen (never a second step). */
	const stepBack = (key: string) => {
		if (gameRef.current.undoKey === key) gameRef.current.undo();
		pendingUndo.set(user, null);
		setPending(null);
		focusBoard();
	};
	// The paid undo: charged once on the server (the entry's id is the request id), THEN the board
	// steps back. Too few coins: a sheet (free play goes on; a video only where one can be played).
	const undo = async () => {
		const key = pending ?? game.undoKey;
		if (game.committing && !undoBusy) {
			setUndoQueued(true);
			return;
		}
		if (undoBusy || !key || !playing || (!pending && !game.canUndo)) return;
		interacted.current = true;
		setUndoNote(null);
		if (undoPrice === 0) return stepBack(key); // (an undo price of 0 in the configuration: free)
		if (undoPrice === null) return;
		setUndoBusy(true);
		pendingUndo.set(user, key);
		setPending(key);
		const result = await chargeUndo(key, undoPrice);
		setUndoBusy(false);
		if (result.kind === "paid") {
			stepBack(key);
			setUndoNote(result.balance !== null ? `موجودی: ${fa(result.balance)} سکه` : `${fa(undoPrice)} سکه کم شد`);
		} else if (result.kind === "coins") {
			pendingUndo.set(user, null);
			setPending(null);
			setCoinsSheet(true);
		} else if (result.kind === "refused") {
			pendingUndo.set(user, null);
			setPending(null);
			setUndoNote(result.message);
		} else {
			// No answer and the server could not be asked: kept; tapping again sends the same id (never twice).
			setUndoNote("اتصال برقرار نشد. «برگشت یک حرکت» را دوباره بزن؛ دوبار حساب نمی‌شود.");
		}
	};
	const undoRef = useRef(undo);
	undoRef.current = undo;
	useEffect(() => {
		if (!undoQueued || game.committing) return;
		setUndoQueued(false);
		void undoRef.current();
	}, [undoQueued, game.committing]);
	// The note (the coins left after an undo) shows for 5 s under the button, then goes by itself.
	useEffect(() => {
		if (!undoNote || pending) return undefined;
		const t = window.setTimeout(() => setUndoNote(null), 5000);
		return () => window.clearTimeout(t);
	}, [undoNote, pending]);
	// A reload with an undo unsettled: ask the server first. Paid → the undo is given (once); not → nothing was taken.
	const settled = useRef(false);
	useEffect(() => {
		if (settled.current || game.isLoading || game.needsStart) return;
		settled.current = true;
		const key = pendingUndo.get(user);
		if (!key) return;
		setPending(key);
		void undoStatus(key).then((status) => {
			if (status === null) {
				setUndoNote("اتصال برقرار نشد. «برگشت یک حرکت» را دوباره بزن؛ دوبار حساب نمی‌شود.");
				return;
			}
			if (status.charged) stepBack(key);
			else {
				pendingUndo.set(user, null);
				setPending(null);
			}
		});
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [game.isLoading, game.needsStart]);
	// (2026-12-03, the owner: no «·» before the price — it read as a Persian zero) the price in its own pill
	const undoLabel = (
		<span className="g48-undo-label">
			<span>برگشت یک حرکت</span>
			{undoPrice ? <span className="g48-undo-price">{fa(undoPrice)} سکه</span> : null}
		</span>
	);
	// Arrows also work when the focus is on nothing in particular (the page itself).
	const moveRef = useRef(move);
	moveRef.current = move;
	useEffect(() => {
		const onWindowKey = (e: globalThis.KeyboardEvent) => {
			const active = document.activeElement;
			if (e.defaultPrevented || (active && active !== document.body)) return;
			const dir = KEYS[e.key];
			if (dir && !e.ctrlKey && !e.metaKey && !e.altKey) {
				e.preventDefault();
				moveRef.current(dir);
			}
		};
		window.addEventListener("keydown", onWindowKey);
		return () => window.removeEventListener("keydown", onWindowKey);
	}, []);

	const onKey = (e: KeyboardEvent<HTMLElement>) => {
		if (modal) {
			if (e.key === "Escape" && confirm) {
				e.preventDefault();
				setConfirm("");
			}
			if (e.key === "Tab" && dialogRef.current) {
				const buttons = [...dialogRef.current.querySelectorAll<HTMLButtonElement>("button:not(:disabled)")];
				if (e.shiftKey && document.activeElement === buttons[0]) {
					e.preventDefault();
					buttons[buttons.length - 1]?.focus();
				} else if (!e.shiftKey && document.activeElement === buttons[buttons.length - 1]) {
					e.preventDefault();
					buttons[0]?.focus();
				}
			}
			return;
		}
		const dir = KEYS[e.key];
		if (dir && !e.ctrlKey && !e.metaKey && !e.altKey) {
			e.preventDefault();
			move(dir);
		}
	};
	// A swipe ANYWHERE on the screen is a move while a round is in play, not only on the board (owner,
	// 2026-11-28) — also on the empty strip under the game, which is the page's, not the game's: the
	// press is read on the window. Not captured (a captured pointer would turn every tap on a button
	// into a tap on the page). A swipe that began on a button moves and does not also press it.
	const swipeOn = playing && !modal && !help;
	const swipeOnRef = useRef(swipeOn);
	swipeOnRef.current = swipeOn;
	const swallowClick = useRef(false);
	// No page scroll or pull-to-refresh under the finger anywhere on the screen while swiping is on.
	useEffect(() => {
		document.documentElement.classList.toggle("g48-swiping", swipeOn);
		return () => document.documentElement.classList.remove("g48-swiping");
	}, [swipeOn]);
	useEffect(() => {
		const down = (e: globalThis.PointerEvent) => {
			if (!swipeOnRef.current || e.isPrimary === false || e.button !== 0) return;
			const target = e.target as Element | null;
			if (target?.closest('[role="dialog"], .gs-backdrop, .g48-help, .bd-toast, input, select, textarea, a')) return;
			press.current = { x: e.clientX, y: e.clientY, id: e.pointerId };
		};
		window.addEventListener("pointerdown", down);
		return () => window.removeEventListener("pointerdown", down);
	}, []);
	useEffect(() => {
		const up = (e: globalThis.PointerEvent) => {
			const p = press.current;
			if (!p || p.id !== e.pointerId) return;
			press.current = null;
			const dx = e.clientX - p.x;
			const dy = e.clientY - p.y;
			if (Math.max(Math.abs(dx), Math.abs(dy)) < 20) return;
			swallowClick.current = true;
			window.setTimeout(() => (swallowClick.current = false), 400);
			moveRef.current(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "right" : "left") : dy > 0 ? "down" : "up");
		};
		const cancel = () => (press.current = null);
		const click = (e: MouseEvent) => {
			if (!swallowClick.current) return;
			swallowClick.current = false;
			e.preventDefault();
			e.stopPropagation();
		};
		window.addEventListener("pointerup", up);
		window.addEventListener("pointercancel", cancel);
		window.addEventListener("click", click, true);
		return () => {
			window.removeEventListener("pointerup", up);
			window.removeEventListener("pointercancel", cancel);
			window.removeEventListener("click", click, true);
		};
	}, []);

	// Tiles keep their engine id, so the design's CSS slides them; a merged tile (changed value) does the
	// jelly bounce, a new one spawns. Each change is TIMESTAMPED and its class kept for the effect's
	// length: the re-renders right after a merge (the «+12», the engine clearing the two old tiles) used
	// to recompute against the already-updated values and take the class off within a frame, so the
	// effect was cut short (2026-11-28). The tile's inner <b> is keyed by value, so a repeat restarts it.
	const tiles = game.tilesByIds.map((id) => game.tiles[id]).filter(Boolean);
	const now = Date.now();
	if (flags.current.board !== game.tiles) {
		const previous = seen.current;
		for (const t of tiles) {
			const before = previous.get(t.id);
			if (before !== undefined && before !== t.value) flags.current.pop.set(t.id, now);
			if (before === undefined && previous.size > 0) flags.current.spawn.set(t.id, now);
		}
		flags.current.board = game.tiles;
		seen.current = new Map(tiles.map((t) => [t.id, t.value]));
	}
	const fresh = (at: number | undefined) => at !== undefined && now - at < EFFECT_MS;
	const drawn = tiles.map((t) => ({ ...t, pop: fresh(flags.current.pop.get(t.id)), spawn: fresh(flags.current.spawn.get(t.id)) }));
	const maxTile = tiles.length ? Math.max(...tiles.map((t) => t.value)) : 0;

	const dialog: Record<string, [string, string]> = {
		ready: ["عددها را به هم برسان", playCost === undefined ? "هزینهٔ بازی در حال دریافت است…" : playCost ? `هر بازی ${fa(playCost)} سکه${points !== undefined ? ` · موجودی تو ${fa(points)} سکه` : ""}` : "بازی رایگان است."],
		win: ["۲۰۴۸ را ساختی!", `امتیاز این بازی: ${fa(game.score)}. یک رکورد بزرگ‌تر؟`],
		lost: ["این دور تمام شد", `حرکتی باقی نمانده؛ امتیاز نهایی ${fa(game.score)}.`],
		reset: ["از نو شروع کنیم؟", playCost ? `صفحهٔ فعلی پاک می‌شود و بازی تازه ${fa(playCost)} سکه هزینه دارد؛ رکوردت می‌ماند.` : "صفحهٔ فعلی پاک می‌شود و بازی تازه شروع می‌شود؛ رکوردت می‌ماند."],
	};

	return (
		<div className="bd-game-page">
			<article className={`g48 ${gameStyleClass("g48", bdStyle)} ${scheme === "dark" ? "g48-dark" : ""}`} dir="rtl" aria-label="بازی ۲۰۴۸" onKeyDown={onKey} data-swipe={swipeOn ? "" : undefined}>
				<GameSettings open={showSettings} onClose={() => setShowSettings(false)} game="۲۰۴۸" look={bdStyle} dark={scheme === "dark"} rows={[
					{ kind: "toggle", id: "sound", label: "صدای بازی", on: sound, onChange: (on) => { interacted.current = true; setSound(on); } },
					{ kind: "action", id: "new", label: "بازی تازه", hint: `صفحهٔ فعلی پاک می‌شود${playCost ? ` و بازی تازه ${fa(playCost)} سکه هزینه دارد` : ""}؛ رکوردت می‌ماند.`, button: "شروع دوباره…", disabled: game.isCharging || game.needsStart, onClick: () => { setShowSettings(false); setConfirm("reset"); } },
					{ kind: "action", id: "best", label: "بهترین امتیاز", hint: `بهترین امتیاز تو روی این دستگاه: ${best.toLocaleString("fa-IR")}`, button: "صفر کردن", confirm: "بهترین امتیاز پاک شود؟", disabled: best === 0, onClick: () => { try { localStorage.setItem(bestKey(), "0"); } catch { /* not remembered */ } setBest(0); } },
				]} />
				<GameBar playing={barPlaying}>
				<header className="g48-header" {...inertIf(!!modal)}>
					<div className="g48-brand">
						<span className="g48-mark" aria-hidden="true">
							<b>2</b>
							<b>4</b>
						</span>
						<div>
							<h2 id="game-title" tabIndex={-1}>
								۲۰۴۸
							</h2>
						</div>
					</div>
					<div className="g48-tools">
						<button type="button" className="g48-icon" aria-label={sound ? "قطع صدای بازی" : "پخش صدای بازی"} aria-pressed={sound} onClick={() => { interacted.current = true; setSound(!sound); }}>
							<Icon name={sound ? "volume-2" : "volume-x"} />
						</button>
						<GameSettingsButton className="g48-icon" open={showSettings} onClick={() => setShowSettings((v) => !v)} />
						<button type="button" className="g48-icon" aria-label="راهنمای بازی" aria-expanded={help} onClick={() => setHelp(!help)}>
							<Icon name="circle-help" />
						</button>
						<button type="button" className="g48-icon" aria-label="خروج از بازی" disabled={game.isCharging} onClick={() => (playing ? askExit() : quit())}>
							<Icon name="arrow-left" />
						</button>
					</div>
				</header>
				</GameBar>
				<section className="g48-help" hidden={!help}>
					<b>یک حرکت، یک ترکیب</b>
					<p>عددهای یکسان را با کشیدن روی صفحه یا کلیدهای جهت‌نما به هم برسان. هر ترکیب به امتیاز بازی اضافه می‌شود. هدف، ساختن کاشی ۲۰۴۸ است؛ زمان محدودی ندارد.</p>
					<small>
						{playCost ? `هر بازی ${fa(playCost)} سکه از کیف کم می‌کند` : "بازی رایگان است"}
						{undoPrice ? `؛ هر «برگشت یک حرکت» ${fa(undoPrice)} سکه.` : "."} امتیاز و رکورد خود بازی به کیف اضافه نمی‌شوند.
					</small>
					<EntryFeeNote fee={playCost} />
				</section>
				<div className="g48-layout">
					<section className="g48-play">
						{/* At the top (owner, 2026-11-28): undo, and «بازی مجدد» behind its own question (it clears
						    the board and costs a new entry). Leaving is the header's arrow and Back. */}
						<div className="g48-main-actions" {...inertIf(!!modal)}>
							<button
								type="button"
								className="g48-primary"
								disabled={undoBusy || undoPrice === null || !playing || (!pending && !game.canUndo)}
								aria-busy={undoBusy || undefined}
								onClick={() => void undo()}
							>
								<Icon name={undoBusy ? "loader-circle" : "undo-2"} className={undoBusy ? "bd-spin" : undefined} />
								{undoLabel}
							</button>
							<button type="button" className="g48-secondary" disabled={game.isCharging || game.needsStart} onClick={() => setConfirm("reset")}>
								<Icon name="rotate-ccw" />
								بازی مجدد
							</button>
						</div>
						<p className="g48-undo-note" role="status" aria-live="polite">
							{undoNote ?? ""}
						</p>
						<div className="g48-scorebar">
							<div>
								<span>امتیاز بازی</span>
								<strong>{fa(game.score)}</strong>
								<em key={game.score} className={gain ? "g48-gain" : ""} aria-hidden="true">
									{gain ? `+${fa(gain)}` : ""}
								</em>
							</div>
							<div>
								<span>رکورد این دستگاه</span>
								<strong>{fa(best)}</strong>
							</div>
						</div>
						<div className="g48-board-frame" data-end={endFx ? "" : undefined}>
							<button
								type="button"
								ref={boardRef}
								className="g48-board"
								aria-label={`صفحهٔ ۲۰۴۸، امتیاز ${fa(game.score)}، بزرگ‌ترین کاشی ${fa(maxTile)}؛ کلیدهای جهت‌نما برای حرکت.`}
								disabled={!!modal}
							>
								<span className="g48-grid" aria-hidden="true">
									{Array.from({ length: 16 }, (_, i) => (
										<span key={i} />
									))}
								</span>
								<span className="g48-tiles" aria-hidden="true">
									{drawn.map((t) => (
										<span
											key={t.id}
											className={`g48-tile${t.pop ? " g48-pop" : ""}${t.spawn ? " g48-spawn" : ""}`}
											data-value={t.value}
											style={{ "--x": t.position[0], "--y": t.position[1] } as CSSProperties}
										>
											{/* keyed by value: a tile that merges on two moves in a row wobbles both times */}
											<b key={t.value}>{digits(t.value)}</b>
										</span>
									))}
								</span>
							</button>
							{modal ? (
								<div className="g48-overlay">
									<div className="g48-dialog" ref={dialogRef} role="dialog" aria-modal="true" aria-label="وضعیت بازی">
										<span className="g48-dialog-number" aria-hidden="true">
											{modal === "ready" || modal === "win" ? "۲۰۴۸" : fa(game.score)}
										</span>
										<h3>{dialog[modal][0]}</h3>
										<p>{dialog[modal][1]}</p>
										{modal === "ready" || modal === "reset" || modal === "lost" || modal === "win" ? <EntryFeeNote fee={playCost} /> : null}
										{problem ? (
											<p className="g48-problem" role="alert">
												{problem}
											</p>
										) : null}
										<div className="g48-dialog-actions">
											<>
													<button type="button" className="g48-primary" disabled={game.isCharging} onClick={() => void start()}>
														{game.isCharging ? "در حال شروع…" : withCost(modal === "reset" ? "شروع دوباره" : modal === "ready" ? "شروع بازی" : "بازی تازه", playCost)}
													</button>
													{modal === "reset" ? (
														<button type="button" className="g48-secondary" onClick={() => setConfirm("")}>
															ادامهٔ همین بازی
														</button>
													) : modal === "lost" && game.canUndo ? (
														<button type="button" className="g48-secondary" disabled={undoBusy || undoPrice === null} onClick={() => void undo()}>
															{undoLabel}
														</button>
													) : null}
											</>
										</div>
									</div>
								</div>
							) : null}
						</div>
					</section>
				</div>
				{coinsSheet && undoPrice ? <UndoCoinsSheet price={undoPrice} onClose={() => { setCoinsSheet(false); focusBoard(); }} /> : null}
				<p className="g48-sr" aria-live="polite">
					{game.status === "won" ? "۲۰۴۸ ساخته شد" : game.status === "lost" ? "بازی تمام شد" : `امتیاز ${fa(game.score)}`}
				</p>
			</article>
		</div>
	);
}

/** «۲۰۴۸» in the Bordino-2048-Game-Design look, on the app's own 2048 engine and paid start. */
export default function Game2048() {
	const allowed = useRequireLogin();
	if (!allowed) return null;
	return (
		<PersistedGameProvider>
			<View />
		</PersistedGameProvider>
	);
}
