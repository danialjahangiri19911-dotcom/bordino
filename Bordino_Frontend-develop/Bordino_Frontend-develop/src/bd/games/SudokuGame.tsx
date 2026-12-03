"use client";

import LiquidFill from "../LiquidFill";
import { type CSSProperties, type KeyboardEvent, useCallback, useEffect, useRef, useState } from "react";

import { useRouter } from "next/navigation";

import Icon from "../Icon";
import { gameStyleClass, useBdStyle, useResolvedScheme } from "../appearance";
import GameSettings, { GameSettingsButton } from "../GameSettings";
import { fa } from "../format";
import { withCost } from "../gamePrices";
import { GameBar } from "../autoHide";
import { askLeave, useBackHandler } from "../back";
import { EntryFeeNote, askBuyCoins } from "../entryFee";
import { useDismissOutside } from "../dismiss";
import { R, useRequireLogin } from "../ui";
import { type Soundtrack, createSoundtrack } from "./soundtrack";
import "./sudoku.css";
import { haptic } from "../haptics";

import { gameErrorMessage } from "@/api/games/request";
import { sudokuApi } from "@/api/games/sudoku/api";
import useChargeGamePlay from "@/api/games/useChargeGamePlay";
import useGetPlayCost from "@/api/games/useGetPlayCost";
import { GAME_URLS } from "@/api/urls";
import { useSudokuStore } from "@/libs/games/sudoku/storage";
import type { CellValue, Difficulty, GameConfig, Index } from "@/libs/games/sudoku/types";
import { useSudoku } from "@/libs/hooks/useSudoku";
import { fetchWithAuth } from "@/libs/http/query";

const LEVELS: [Difficulty, string][] = [
	["easy", "آسان"],
	["medium", "متوسط"],
	["hard", "سخت"],
];
const label = (d: Difficulty | null) => LEVELS.find(([k]) => k === d)?.[1] ?? "آسان";
const box = (x: number, y: number) => Math.floor(x / 3) * 3 + Math.floor(y / 3);
const peers = (a: { x: number; y: number } | null, x: number, y: number) =>
	!!a && !(a.x === x && a.y === y) && (a.x === x || a.y === y || box(a.x, a.y) === box(x, y));
const clock = (s: number) => `${fa(Math.floor(s / 60)).padStart(2, "۰")}:${fa(s % 60).padStart(2, "۰")}`;
const DIGITS = "۱۲۳۴۵۶۷۸۹";
/** `inert` while a dialog is open (React 18 has no typed prop for it; the DOM attribute works). */
export const inertIf = (on: boolean) => (on ? ({ inert: true } as Record<string, boolean>) : {});

type Confirm = "" | "new" | "level";
type Modal = "" | "ready" | "won" | "lost" | "pause" | Confirm;

/**
 * «سودوکو» in the Bordino-Sudoku-Game-Design look, on the app's own sudoku engine: every game is
 * paid for on the server (wallet/games/charge) after the level is checked (game/configuration), the
 * time, mistakes and hints come from that configuration, and finished rows and wins are recorded by
 * useRecordSudokuActions. Saves stay per account on this device (useSudokuStore).
 */
export default function SudokuGame() {
	const allowed = useRequireLogin();
	const { push } = useRouter();
	const scheme = useResolvedScheme();
	const bdStyle = useBdStyle();
	const game = useSudoku();
	const { isMediumUnlocked, isHardUnlocked, getCompletionCounts } = useSudokuStore();
	const { chargeAsync, isCharging } = useChargeGamePlay();
	const [level, setLevel] = useState<Difficulty>("easy");
	const [confirm, setConfirm] = useState<Confirm>("");
	// The shared «leave now?» sheet is open: the game is paused under it, without its own dialog.
	const [asking, setAsking] = useState(false);
	// A charge on its way (start or continue): the buttons that would replace the board wait.
	const [paying, setPaying] = useState(false);
	const [pendingLevel, setPendingLevel] = useState<Difficulty | null>(null);
	const [noteMode, setNoteMode] = useState(false);
	const [help, setHelp] = useState(false);
	const [sound, setSound] = useState(true);
	const [showSettings, setShowSettings] = useState(false);
	const [problem, setProblem] = useState<string | null>(null);
	const [live, setLive] = useState("");
	const [hidden, setHidden] = useState(false);
	const busy = useRef(false);
	const interacted = useRef(false);
	const music = useRef<Soundtrack | null>(null);
	const dialogRef = useRef<HTMLDivElement>(null);
	const cellsRef = useRef<HTMLDivElement>(null);

	// The price of the level on the board (or the one chosen): each level has its own.
	const { data: costData, refetch: refetchCost } = useGetPlayCost({ gameName: "sudoku", difficulty: game.difficulty ?? level });
	const playCost = costData?.result?.play_cost ?? undefined;
	const points = costData?.result?.current_amount;
	const unlockedLevel = (d: Difficulty) => d === "easy" || (d === "medium" && isMediumUnlocked()) || (d === "hard" && isHardUnlocked());
	const completions = getCompletionCounts();
	const { board, status, selectedCell, conflicts, numberProgress } = game;
	// Cell effects (the owner, 2026-11-29: «jelly bounce like 2048»), worked out once per board change and
	// TIMESTAMPED (a re-render must not cut them short, as it did in 2048): the number just placed does
	// the jelly bounce, or shakes red with a buzz when it repeats in its row/column/box; a row, column or
	// 3×3 box it completes bounces as a wave, outward from it. Prefilled numbers and a loaded or new
	// board never animate.
	const seenValues = useRef<Map<string, number | null>>(new Map());
	const fxBoard = useRef<unknown>(null);
	const cellFx = useRef<Map<string, { kind: "pop" | "wrong" | "wave"; at: number; delay: number }>>(new Map());
	// The number key used reacts as its cell does (the owner, 2026-11-29): a bounce when right, a red
	// shake when wrong, back to its normal look when the effect ends.
	const keyFx = useRef<{ n: number; kind: "pop" | "wrong"; at: number } | null>(null);
	if (fxBoard.current !== board) {
		const before = seenValues.current;
		const now = Date.now();
		const placed: [number, number][] = [];
		if (before.size && board.length) {
			board.forEach((row, x) =>
				row.forEach((cell, y) => {
					const v = cell?.value ?? null;
					if (v !== null && !cell?.prefilled && before.get(`${x}-${y}`) !== v) placed.push([x, y]);
				}),
			);
		}
		// (one number at a time: more changes at once is a new or loaded board, not a move)
		if (placed.length === 1) {
			const [px, py] = placed[0];
			// (a «کمک» number is the right one: never the wrong-move shake / buzz, even beside a wrong number)
			const wrong = !!conflicts[px]?.[py] && !board[px]?.[py]?.hinted;
			cellFx.current.set(`${px}-${py}`, { kind: wrong ? "wrong" : "pop", at: now, delay: 0 });
			const placedValue = board[px]?.[py]?.value;
			if (placedValue) keyFx.current = { n: placedValue, kind: wrong ? "wrong" : "pop", at: now };
			if (wrong) haptic("error");
			else {
				const filled = (cells: [number, number][]) => cells.every(([x, y]) => board[x]?.[y]?.value && !conflicts[x]?.[y]);
				const was = (cells: [number, number][]) => cells.every(([x, y]) => (x === px && y === py ? false : !!before.get(`${x}-${y}`)));
				const bx = Math.floor(px / 3) * 3;
				const by = Math.floor(py / 3) * 3;
				const units: [number, number][][] = [
					Array.from({ length: 9 }, (_, i) => [px, i] as [number, number]),
					Array.from({ length: 9 }, (_, i) => [i, py] as [number, number]),
					Array.from({ length: 9 }, (_, i) => [bx + Math.floor(i / 3), by + (i % 3)] as [number, number]),
				];
				for (const unit of units) {
					if (!filled(unit) || was(unit)) continue;
					for (const [x, y] of unit) {
						if (x === px && y === py) continue;
						const step = Math.max(Math.abs(x - px), Math.abs(y - py));
						const prev = cellFx.current.get(`${x}-${y}`);
						const delay = 120 + step * 45;
						if (!prev || prev.at !== now || prev.delay > delay) cellFx.current.set(`${x}-${y}`, { kind: "wave", at: now, delay });
					}
				}
			}
		}
		fxBoard.current = board;
		seenValues.current = new Map(board.flatMap((row, x) => row.map((cell, y) => [`${x}-${y}`, cell?.value ?? null] as [string, number | null])));
	}
	const fxOf = (x: number, y: number) => {
		const f = cellFx.current.get(`${x}-${y}`);
		return f && Date.now() - f.at < 1400 + f.delay ? f : null;
	};
	const playing = status === "playing" && board.length > 0;
	const modal: Modal = confirm || (status === "menu" || !board.length ? "ready" : status === "won" ? "won" : status === "lost" ? "lost" : game.paused && !asking ? "pause" : "");
	// Android Back: closes the open question, asks «از بازی خارج شوی؟» mid-game, else leaves (as the
	// header's exit button does).
	// A charge on its way (start/continue) holds Back: leaving now would lose what is being paid for.
	// Leaving mid-game: the time stops while the shared question is open, and runs again on staying.
	const askExit = () => {
		const wasPaused = game.paused;
		if (!wasPaused) game.pause();
		setAsking(true);
		askLeave(
			{
				title: "از بازی خارج می‌شوی؟",
				text: "بازی متوقف و روی همین دستگاه نگه داشته می‌شود؛ هر وقت برگردی ادامه می‌دهی و ورودی دوباره کم نمی‌شود.",
				yes: "خروج",
				no: "ادامهٔ بازی",
			},
			() => {
				music.current?.stop();
				push(R.games);
			},
			() => {
				setAsking(false);
				if (!wasPaused) game.resume();
			},
		);
	};
	// Nothing at stake (no game running): leave at once (product review 2026-11-26, the owner's choice).
	const quit = () => {
		music.current?.stop();
		push(R.games);
	};
	useBackHandler(true, () => (busy.current ? undefined : confirm ? setConfirm("") : playing ? askExit() : quit()));
	// A tap outside the box: a question is answered «stay» (as its second button), a pause ends.
	// The start, win and loss boxes stay: each needs a choice.
	// The top bar is out of the way while a board is in play (GameBar: handle / pull at the top).
	const barPlaying = playing && !modal;
	useDismissOutside(!!confirm || modal === "pause", dialogRef, () => {
		if (confirm) {
			setPendingLevel(null);
			setConfirm("");
		} else {
			interacted.current = true;
			game.resume();
		}
	});

	// ── music: one switch for music and effects; never in a hidden tab or behind a dialog ──
	useEffect(() => {
		music.current = createSoundtrack();
		const onVisible = () => setHidden(document.hidden);
		// Leaving the tab pauses the game (the clock and the music stop, as in the design).
		const pauseOnHide = () => document.hidden && pauseRef.current();
		document.addEventListener("visibilitychange", pauseOnHide);
		document.addEventListener("visibilitychange", onVisible);
		return () => {
			document.removeEventListener("visibilitychange", onVisible);
			document.removeEventListener("visibilitychange", pauseOnHide);
			music.current?.destroy();
		};
	}, []);
	const pauseRef = useRef(() => undefined as void);
	pauseRef.current = () => {
		if (game.status === "playing" && !game.paused) game.pause();
	};
	// No background music (the owner, 2026-12-02): only the number-entry sound (enter) plays.

	useEffect(() => {
		if (game.difficulty) setLevel(game.difficulty);
	}, [game.difficulty]);
	useEffect(() => {
		if (modal) dialogRef.current?.querySelector<HTMLButtonElement>("button:not(:disabled)")?.focus({ preventScroll: true });
	}, [modal]);
	useEffect(() => {
		if (status === "won") setLive("جدول کامل شد");
		if (status === "lost") setLive("این بار تمام شد");
	}, [status]);

	/** Level checked on the server, the game paid for, then a new board (one at a time). */
	const start = useCallback(
		async (difficulty: Difficulty) => {
			if (busy.current) return;
			busy.current = true;
			setProblem(null);
			let config: GameConfig | undefined;
			try {
				const { data } = await fetchWithAuth(`${GAME_URLS.CONFIG}?difficulty_level=${difficulty}&game_name=sudoku`, {});
				config = (data as { result?: GameConfig })?.result;
				if (!config) throw new Error("no config");
			} catch {
				setProblem("این سطح در دسترس نیست.");
				busy.current = false;
				return;
			}
			setPaying(true);
			try {
				// The server charges the game and issues its board (one solution); the rewards are
				// paid there against it. The level must be unlocked on the server too.
				const { round } = await sudokuApi.start(difficulty);
				void refetchCost();
				setNoteMode(false);
				setConfirm("");
				// The configuration checked before paying: no second request after the charge.
				game.startServerRound(difficulty, config, round.puzzle, round.id);
			} catch (e) {
				// Not enough coins (the server refuses before charging anything): «خرید سکه».
				const message = gameErrorMessage(e);
				if (message.includes("کافی")) askBuyCoins(push, playCost ?? 0, costData?.result ? Number(costData.result.current_amount) : null);
				else setProblem(message);
			} finally {
				busy.current = false;
				setPaying(false);
			}
		},
		[refetchCost, game, push, playCost, costData],
	);

	/** After a loss: pay again and carry on with the same board (mistakes reset, as before). */
	const continueAfterLoss = async () => {
		if (busy.current) return;
		busy.current = true;
		setPaying(true);
		setProblem(null);
		try {
			// At this board's level: a continuation costs what its level costs.
			await chargeAsync({ game_name: "sudoku", difficulty: game.difficulty ?? level });
			void refetchCost();
			game.continueAfterLoss();
		} catch (e) {
			const message = gameErrorMessage(e);
			if (message.includes("کافی")) askBuyCoins(push, playCost ?? 0, costData?.result ? Number(costData.result.current_amount) : null);
			else setProblem(message);
		} finally {
			busy.current = false;
			setPaying(false);
		}
	};

	const toMenu = () => {
		// Not while a payment is on its way: a paid continuation would land on an empty menu.
		if (busy.current) return;
		game.exitToMenu();
		setConfirm("");
		setProblem(null);
		setNoteMode(false);
	};

	const sel = selectedCell;
	const selCell = sel ? board[sel.x]?.[sel.y] : null;
	const fixed = !sel || !!selCell?.prefilled || !!selCell?.hinted;
	// The player's wrong numbers that a «کمک» found (flash red for a moment; keyed so each hint replays it).
	const hintWrong = new Set(game.hintWrong.map(([r, c]) => `${r}-${c}`));
	const selValue = selCell?.value ?? null;

	const enter = (n: CellValue) => {
		if (!playing || modal || fixed) return;
		interacted.current = true;
		if (noteMode) {
			if (!selCell?.value) game.toggleNote(n);
			return;
		}
		game.fillCell(n);
		if (sound) music.current?.effect();
	};
	const move = (dx: number, dy: number) => {
		const x = Math.max(0, Math.min(8, (sel?.x ?? 0) + dx)) as Index;
		const y = Math.max(0, Math.min(8, (sel?.y ?? 0) + dy)) as Index;
		game.selectCell(x, y);
		cellsRef.current?.querySelector<HTMLButtonElement>(`[data-cell="${x}-${y}"]`)?.focus({ preventScroll: true });
	};

	const onKey = (e: KeyboardEvent<HTMLElement>) => {
		if (modal) {
			if (e.key === "Escape" && confirm) {
				e.preventDefault();
				setConfirm("");
			}
			if (e.key === "Tab" && dialogRef.current) {
				const buttons = [...dialogRef.current.querySelectorAll<HTMLButtonElement>("button:not(:disabled)")];
				const first = buttons[0];
				const last = buttons[buttons.length - 1];
				if (e.shiftKey && document.activeElement === first) {
					e.preventDefault();
					last?.focus();
				} else if (!e.shiftKey && document.activeElement === last) {
					e.preventDefault();
					first?.focus();
				}
			}
			return;
		}
		if (!playing || (e.target as HTMLElement).closest("select")) return;
		interacted.current = true;
		const n = DIGITS.indexOf(e.key) + 1 || "123456789".indexOf(e.key) + 1;
		if (n) {
			e.preventDefault();
			enter(n as CellValue);
			return;
		}
		if (["Delete", "Backspace", "0", "۰"].includes(e.key)) {
			e.preventDefault();
			if (!fixed) game.eraseCell();
			return;
		}
		if (e.key.toLowerCase() === "n") {
			e.preventDefault();
			setNoteMode((v) => !v);
			return;
		}
		if (e.key.toLowerCase() === "z" && (e.ctrlKey || e.metaKey)) {
			e.preventDefault();
			game.undo();
			return;
		}
		// The board is drawn left-to-right: the arrows move physically.
		const d = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[e.key];
		if (d) {
			e.preventDefault();
			move(d[0], d[1]);
		}
	};

	if (!allowed) return null;

	const lives = Math.max(0, game.maxMistakes - game.mistakes);
	const canHint = playing && game.remainingHints > 0 && !fixed && !selValue;
	// A locked level opens by winning, never by paying (2026-11-30): its lock says how.
	const lockNote = (key: Difficulty) => (unlockedLevel(key) ? "" : key === "medium" ? " · با ۱ برد آسان باز می‌شود" : " · با ۲ برد متوسط باز می‌شود");
	const unlockText =
		completions.easy < 1
			? "با یک برد آسان، سطح متوسط باز می‌شود."
			: completions.medium < 2
				? `برای سطح سخت: ${fa(Math.min(2, completions.medium))} از ۲ برد متوسط.`
				: "هر سه سطح باز است.";
	const selectionText = !playing
		? "برای شروع، سطح را انتخاب کن."
		: !sel
			? "یک خانه را انتخاب کن."
			: fixed
				? "این عدد ثابت است؛ یک خانهٔ خالی را انتخاب کن."
				: noteMode
					? "یادداشت روشن است؛ عددهای احتمالی را انتخاب کن."
					: `سطر ${fa(sel.x + 1)}، ستون ${fa(sel.y + 1)} · عدد دلخواه را وارد کن.`;
	const dialog: Record<string, [string, string]> = {
		ready: ["یک جدول، یک ذهن آرام", playCost === undefined ? "هزینهٔ بازی در حال دریافت است…" : playCost ? `هر بازی ${fa(playCost)} سکه${points !== undefined ? ` · موجودی تو ${fa(points)} سکه` : ""}` : "بازی رایگان است؛ سطح‌ها با برد باز می‌شوند."],
		won: ["عالی بود، جدول کامل شد!", `${fa(game.mistakes)} خطا · ${fa(game.maxHints - game.remainingHints)} کمک · ${unlockText}`],
		lost: [
			"این بار تمام شد",
			`${game.mistakes >= game.maxMistakes ? "همهٔ فرصت‌ها استفاده شد." : "زمان تمام شد."}${playCost === undefined ? "" : playCost ? ` ادامهٔ همین جدول ${fa(playCost)} سکه است.` : " ادامهٔ همین جدول رایگان است."}`,
		],
		new: ["یک جدول تازه؟", playCost ? "پیشرفت این جدول از بین می‌رود و بازی تازه دوباره سکه می‌گیرد." : "پیشرفت این جدول از بین می‌رود و یک جدول تازه شروع می‌شود."],
		level: ["سطح را عوض کنیم؟", `این جدول کنار گذاشته می‌شود و در سطح ${label(pendingLevel)} بازی تازه شروع می‌کنی.`],
		pause: ["کمی استراحت", "زمان متوقف شده است؛ جدول تا ادامهٔ بازی پنهان است."],
	};

	return (
		<div className="bd-game-page">
			<article className={`sd ${gameStyleClass("sd", bdStyle)} ${scheme === "dark" ? "sd-dark" : ""} ${game.paused ? "sd-paused" : ""}`} dir="rtl" aria-label="بازی سودوکو" onKeyDown={onKey}>
				<GameSettings open={showSettings} onClose={() => setShowSettings(false)} game="سودوکو" look={bdStyle} dark={scheme === "dark"} rows={[
					{ kind: "toggle", id: "sound", label: "صدای بازی", on: sound, onChange: (on) => { interacted.current = true; setSound(on); } },
					{ kind: "choice", id: "level", label: "سطح بازی", hint: playing ? "بعد از پایان این بازی عوض می‌شود." : "سطح قفل با برد در سطح قبلی باز می‌شود.", value: level, options: LEVELS.map(([key, name]) => ({ value: key, label: name, disabled: !unlockedLevel(key) })), onChange: (v) => setLevel(v as Difficulty), disabled: playing },
				]} />
				<GameBar playing={barPlaying}>
				<header className="sd-header" {...inertIf(!!modal && modal !== "pause")}>
					<div className="sd-brand">
						<span className="sd-mark" aria-hidden="true">
							{[1, 0, 3, 0, 5, 0, 7, 0, 9].map((n, i) => (
								<b key={i}>{n ? fa(n) : ""}</b>
							))}
						</span>
						<div>
							<span className="sd-eyebrow">بردینو / بازی‌های فکری</span>
							<h2 id="game-title" tabIndex={-1}>
								سودوکو
							</h2>
						</div>
					</div>
					<div className="sd-header-tools">
						<button type="button" className="sd-icon" aria-label={sound ? "قطع صدای بازی" : "پخش صدای بازی"} aria-pressed={sound} onClick={() => { interacted.current = true; setSound(!sound); }}>
							<Icon name={sound ? "volume-2" : "volume-x"} />
						</button>
						<GameSettingsButton className="sd-icon" open={showSettings} onClick={() => setShowSettings((v) => !v)} />
						<button type="button" className="sd-icon" aria-label="راهنمای بازی" aria-expanded={help} onClick={() => setHelp(!help)}>
							<Icon name="circle-help" />
						</button>
						<button type="button" className="sd-icon" aria-label="خروج از بازی" disabled={paying} onClick={() => (playing ? askExit() : quit())}>
							<Icon name="arrow-left" />
						</button>
					</div>
				</header>
				</GameBar>
				<section className="sd-help" hidden={!help}>
					<b>هر عدد، فقط یک‌بار</b>
					<p>هر سطر، ستون و مربع ۳×۳ باید عددهای ۱ تا ۹ را بدون تکرار داشته باشد. یک خانه را انتخاب کن و عدد را بزن. در حالت یادداشت، عددهای احتمالی را علامت بزن.</p>
					<small>
						{playCost ? "هر بازی سکه می‌گیرد" : "بازی در هر سه سطح رایگان است و حل جدول سکه نمی‌دهد"}؛ زمان، تعداد فرصت و کمک را تنظیمات بازی در سرور تعیین می‌کند. سطح‌ها با برد باز می‌شوند، نه با پرداخت: با یک برد آسان، متوسط و با دو برد متوسط، سخت. صفحه‌کلید: ۱ تا ۹، جهت‌نما، Delete و N برای یادداشت.
					</small>
					<EntryFeeNote fee={playCost} />
				</section>
				<main className="sd-main">
					<div className="sd-meta" {...inertIf(!!modal)}>
						{/* Only the countdown and the hearts are shown (the owner, 2026-11-29: a page without scrolling);
						    their names stay for screen readers. */}
						<div className="sd-time-box bd-liquid-host">
							{/* the time used as a rising liquid, bottom → top (the owner's «Liquid Fill», 2026-11-30; rising 2026-12-01) */}
							<LiquidFill level={game.maxTime > 0 ? 1 - Math.max(0, game.timeRemaining) / game.maxTime : 0} />
							<span className="sd-sr">زمان باقی‌مانده</span>
							<Icon name="timer" className="sd-meta-icon" />
							<strong>{game.maxTime > 0 ? clock(Math.max(0, game.timeRemaining)) : "—"}</strong>
							<button type="button" className="sd-icon" aria-label="مکث بازی" disabled={!playing || game.paused} onClick={() => game.pause()}>
								<Icon name="pause" />
							</button>
						</div>
						<div>
							<strong className="sd-lives" aria-label={`${fa(lives)} فرصت باقی‌مانده`}>
								{Array.from({ length: game.maxMistakes || 3 }, (_, i) => (i < lives ? "♥" : "♡")).join(" ")}
							</strong>
						</div>
					</div>
					<div className="sd-board-wrap">
						<div className="sd-board" ref={cellsRef} role="group" aria-label="جدول سودوکو؛ ۹ سطر و ۹ ستون" dir="ltr" {...inertIf(!!modal)}>
							{(board.length ? board : Array.from({ length: 9 }, () => Array.from({ length: 9 }, () => null))).map((row, x) =>
								row.map((cell, y) => {
									const value = cell?.value ?? null;
									const given = !!cell?.prefilled;
									const hinted = !!cell?.hinted;
									const wrong = !!value && !given && !hinted && !!conflicts[x]?.[y];
									const selected = sel?.x === x && sel?.y === y;
									const notes = cell?.notes ? [...cell.notes] : [];
									const fx = value ? fxOf(x, y) : null;
									const cls = [
										"sd-cell",
										given ? "sd-given" : hinted ? "sd-given sd-hinted" : "sd-entry",
										peers(sel, x, y) ? "sd-peer" : "",
										selValue && value === selValue ? "sd-same" : "",
										selected ? "sd-selected" : "",
										wrong ? "sd-wrong" : "",
										hintWrong.has(`${x}-${y}`) ? "sd-hint-wrong" : "",
										y === 2 || y === 5 ? "sd-box-right" : "",
										x === 2 || x === 5 ? "sd-box-bottom" : "",
									].join(" ");
									return (
										<button
											key={hintWrong.has(`${x}-${y}`) ? `${x}-${y}-w${game.hintFlash}` : `${x}-${y}`}
											type="button"
											className={cls}
											data-cell={`${x}-${y}`}
											aria-pressed={selected}
											aria-label={`سطر ${fa(x + 1)}، ستون ${fa(y + 1)}؛ ${value ? `${fa(value)}${given ? "، ثابت" : hinted ? "، از کمک، ثابت" : wrong ? "، تکراری" : ""}` : notes.length ? `خالی، یادداشت ${notes.map((n) => fa(n)).join("، ")}` : "خالی"}`}
											onClick={() => {
												interacted.current = true;
												if (playing) game.selectCell(x as Index, y as Index);
											}}
										>
											{value ? (
												<span
													key={fx ? `${value}-${fx.kind}-${fx.at}` : value}
													className={fx ? `sd-fx-${fx.kind}` : undefined}
													style={fx?.delay ? ({ animationDelay: `${fx.delay}ms` } as CSSProperties) : undefined}
												>
													{fa(value)}
												</span>
											) : notes.length ? (
												<span className="sd-notes" aria-hidden="true">
													{Array.from({ length: 9 }, (_, n) => (
														<i key={n}>{notes.includes((n + 1) as CellValue) ? fa(n + 1) : ""}</i>
													))}
												</span>
											) : null}
										</button>
									);
								}),
							)}
						</div>
						{modal ? (
							<div className="sd-overlay">
								<section className="sd-dialog" ref={dialogRef} role="dialog" aria-modal="true" aria-label="وضعیت سودوکو">
									<span className="sd-dialog-symbol" aria-hidden="true">
										۹ × ۹
									</span>
									<h3>{dialog[modal][0]}</h3>
									<p>{dialog[modal][1]}</p>
									{modal !== "pause" ? <EntryFeeNote fee={playCost} /> : null}
									{problem ? (
										<p className="sd-problem" role="alert">
											{problem}
										</p>
									) : null}
									<div className="sd-dialog-actions">
										{modal === "ready" ? (
											<>
												<div className="sd-level-choice" role="radiogroup" aria-label="سطح بازی">
													{LEVELS.map(([key, name]) => (
														<button key={key} type="button" className="sd-secondary" role="radio" aria-checked={level === key} disabled={!unlockedLevel(key)} onClick={() => setLevel(key)}>
															{name}
															{lockNote(key)}
														</button>
													))}
												</div>
												<button type="button" className="sd-primary" disabled={isCharging || game.isLoadingConfig} onClick={() => { interacted.current = true; void start(level); }}>
													{isCharging || game.isLoadingConfig ? "در حال شروع…" : withCost(`شروع بازی · ${label(level)}`, playCost)}
												</button>
											</>
										) : modal === "pause" ? (
											<button type="button" className="sd-primary" onClick={() => { interacted.current = true; game.resume(); }}>
												ادامهٔ بازی
											</button>
										) : modal === "won" ? (
											<button type="button" className="sd-primary" onClick={toMenu}>
												جدول بعدی
											</button>
										) : modal === "lost" ? (
											<>
												<button type="button" className="sd-primary" disabled={isCharging} onClick={() => void continueAfterLoss()}>
													{isCharging ? "در حال پرداخت…" : "ادامهٔ همین جدول"}
												</button>
												<button type="button" className="sd-secondary" disabled={paying} onClick={toMenu}>
													جدول تازه
												</button>
											</>
										) : (
											<>
												<button
													type="button"
													className="sd-primary"
													onClick={() => {
														if (modal === "level" && pendingLevel) setLevel(pendingLevel);
														setPendingLevel(null);
														toMenu();
													}}
												>
													{modal === "level" ? "تغییر سطح" : "شروع دوباره"}
												</button>
												<button type="button" className="sd-secondary" onClick={() => { setPendingLevel(null); setConfirm(""); }}>
													ادامهٔ همین جدول
												</button>
											</>
										)}
									</div>
								</section>
							</div>
						) : null}
					</div>
					{/* Under the board only a real problem shows (the owner, 2026-12-02: no extra text); the
					    step-by-step guidance is for screen readers. */}
					<p className={game.hintBlocked || game.hintWrong.length ? "sd-selection" : "sd-sr"} aria-live="polite">
						{game.hintWrong.length ? `عدد درست گذاشته شد؛ ${fa(game.hintWrong.length)} عدد قرمز اشتباه است.` : game.hintBlocked ? "کمک این خانه را پیدا نکرد؛ دوباره امتحان کن." : selectionText}
					</p>
					<div className="sd-toolbox" aria-label="ابزار بازی" {...inertIf(!!modal)}>
						<button type="button" disabled={!playing || !game.canUndo} onClick={game.undo}>
							<Icon name="undo-2" />
							<span>برگشت</span>
						</button>
						<button type="button" disabled={!playing || fixed || (!selValue && !selCell?.notes)} onClick={game.eraseCell}>
							<Icon name="eraser" />
							<span>پاک‌کردن</span>
						</button>
						<button type="button" aria-pressed={noteMode} disabled={!playing} onClick={() => setNoteMode(!noteMode)}>
							<Icon name="pencil" />
							<span>یادداشت</span>
						</button>
						<button type="button" disabled={!canHint} onClick={() => game.hint()}>
							<Icon name="lightbulb" />
							<span>کمک · {fa(game.remainingHints)}</span>
						</button>
					</div>
					<div className="sd-keypad" dir="ltr" aria-label="انتخاب عدد" {...inertIf(!!modal)}>
						{Array.from({ length: 9 }, (_, i) => {
							const n = (i + 1) as CellValue;
							const left = Math.max(0, 9 - (numberProgress[n] ?? 0));
							const kf = keyFx.current && keyFx.current.n === n && Date.now() - keyFx.current.at < 1000 ? keyFx.current : null;
							return (
								<button
									key={kf ? `${n}-${kf.at}` : n}
									type="button"
									aria-label={`عدد ${fa(n)}، ${fa(left)} مانده`}
									disabled={!playing || fixed}
									className={[left === 0 ? "sd-digit-complete" : "", kf ? `sd-key-${kf.kind}` : ""].join(" ").trim() || undefined}
									onClick={() => enter(n)}
								>
									<b>{fa(n)}</b>
									{/* how many of this number are left (the count only, no «مانده»: the owner, 2026-11-29) */}
									<small aria-hidden="true">{fa(left)}</small>
								</button>
							);
						})}
					</div>
					<div className="sd-actions" {...inertIf(!!modal)}>
						<button type="button" className="sd-primary" disabled={!playing} onClick={() => setConfirm("new")}>
							<Icon name="rotate-cw" />
							بازی تازه
						</button>
						<label className="sd-level">
							<span>سطح بازی</span>
							<select
								aria-label="سطح بازی"
								value={level}
								onChange={(e) => {
									const next = e.target.value as Difficulty;
									if (!unlockedLevel(next)) return;
									if (playing && next !== game.difficulty) {
										setPendingLevel(next);
										setConfirm("level");
									} else setLevel(next);
								}}
							>
								{LEVELS.map(([key, name]) => (
									<option key={key} value={key} disabled={!unlockedLevel(key)}>
										{name}
										{lockNote(key)}
									</option>
								))}
							</select>
						</label>
					</div>
				</main>
				<p className="sd-sr" aria-live="polite">
					{live}
				</p>
			</article>
		</div>
	);
}
