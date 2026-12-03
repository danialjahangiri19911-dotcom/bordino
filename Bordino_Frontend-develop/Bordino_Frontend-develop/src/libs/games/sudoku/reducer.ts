import {
	computeConflicts,
	computeNumberProgress,
	initializeBoard,
	isBoardCompleteAndValid,
} from "./helpers";
import type { Board, BoardWithMeta, CellValue, GameAction, GameState } from "./types";

import { enableMapSet } from "immer";

import { solveBoard } from "./generation";

// Cell notes are Sets: immer can only draft them with its Map/Set plugin (without it, the first
// move after a note threw and the board went blank).
enableMapSet();

/** A copy of the board for the undo history. JSON would turn the notes' Sets into «{}» (an undo
 * to a noted cell then crashed the board: notes not iterable). */
function snapshot(board: BoardWithMeta): BoardWithMeta {
	return board.map((row) => row.map((cell) => ({ value: cell.value, prefilled: cell.prefilled, notes: cell.notes ? new Set(cell.notes) : null, ...(cell.hinted ? { hinted: true } : {}) })));
}

/** «کمک» numbers stay through undo / redo: an earlier snapshot gets every hinted cell of the board now. */
function keepHints(now: BoardWithMeta, restored: BoardWithMeta): BoardWithMeta {
	now.forEach((row, x) =>
		row.forEach((cell, y) => {
			if (cell.hinted && cell.value) restored[x][y] = { value: cell.value, prefilled: false, notes: null, hinted: true };
		}),
	);
	return restored;
}

// While paused nothing on the board changes and the clock does not run.
const BLOCKED_WHILE_PAUSED = new Set<GameAction["type"]>(["FILL_CELL", "ERASE_CELL", "TOGGLE_NOTE", "HINT", "UNDO", "REDO", "TICK"]);

export function gameReducer(draft: GameState, action: GameAction): void {
	if (draft.paused && BLOCKED_WHILE_PAUSED.has(action.type)) return;
	// The «no answer fits» note is about the last hint only.
	if (action.type !== "TICK" && action.type !== "SELECT_CELL") {
		draft.hintBlocked = false;
		if (action.type !== "HINT") draft.hintWrong = [];
	}
	switch (action.type) {
		case "PAUSE": {
			if (draft.status === "playing") draft.paused = true;
			break;
		}

		case "RESUME": {
			draft.paused = false;
			break;
		}

		case "START_GAME": {
			const { puzzle, solution, difficulty, config, roundId } = action.payload;
			draft.roundId = roundId ?? null;
			const { board, rowCounts, colCounts, squareCounts } =
				initializeBoard(puzzle);
			draft.solution = solution;
			draft.board = board;
			draft.rowCounts = rowCounts;
			draft.colCounts = colCounts;
			draft.squareCounts = squareCounts;
			draft.selectedCell = null;
			draft.history = [board];
			draft.historyIndex = 0;
			draft.difficulty = difficulty;
			draft.status = "playing";
			draft.paused = false;
			draft.mistakes = 0;
			draft.maxTime = config.timer; // may be 0 or positive
			draft.timeRemaining = config.timer; // same as maxTime
			draft.maxMistakes = config.max_errors;
			draft.maxHints = config.hint_count;
			draft.remainingHints = config.hint_count;
			draft.conflicts = computeConflicts(
				board,
				rowCounts,
				colCounts,
				squareCounts,
			);
			draft.numberProgress = computeNumberProgress(
				rowCounts,
				colCounts,
				squareCounts,
			);
			break;
		}

		case "SELECT_CELL": {
			draft.selectedCell = action.payload;
			break;
		}

		case "FILL_CELL": {
			if (!draft.selectedCell) break;
			if (draft.status !== "playing") break;

			const { x, y } = draft.selectedCell;
			const cell = draft.board[x][y];
			if (cell.prefilled || cell.hinted) break;
			const { value } = action.payload;

			// Remember old conflict state for this cell (to detect new mistake)
			const oldConflict = draft.conflicts[x][y];

			// Remove current value if exists
			if (cell.value) {
				const oldVal = cell.value;
				draft.rowCounts[x][oldVal] -= 1;
				draft.colCounts[y][oldVal] -= 1;
				const squareIdx = Math.floor(x / 3) * 3 + Math.floor(y / 3);
				draft.squareCounts[squareIdx][oldVal] -= 1;
				cell.value = null;
				cell.notes = null;
			}

			// Set new value if different
			if (cell.value !== value) {
				cell.value = value;
				cell.notes = null;
				draft.rowCounts[x][value] += 1;
				draft.colCounts[y][value] += 1;
				const squareIdx = Math.floor(x / 3) * 3 + Math.floor(y / 3);
				draft.squareCounts[squareIdx][value] += 1;
			}

			// Recompute conflicts and progress
			draft.conflicts = computeConflicts(
				draft.board,
				draft.rowCounts,
				draft.colCounts,
				draft.squareCounts,
			);
			draft.numberProgress = computeNumberProgress(
				draft.rowCounts,
				draft.colCounts,
				draft.squareCounts,
			);

			// Mistake detection: if this cell now has a conflict AND it didn't have one before,
			// and we actually set a value (not erased), then increment mistakes.
			if (value !== null) {
				const newConflict = draft.conflicts[x][y];
				if (!oldConflict && newConflict) {
					draft.mistakes += 1;
					if (draft.mistakes >= draft.maxMistakes) {
						draft.status = "lost";
					}
				}
			}

			// Win detection
			if (
				draft.status === "playing" &&
				isBoardCompleteAndValid(
					draft.board,
					draft.rowCounts,
					draft.colCounts,
					draft.squareCounts,
				)
			) {
				draft.status = "won";
			}

			// History (only if game still active)
			if (draft.status === "playing" || draft.status === "won") {
				draft.history = draft.history.slice(0, draft.historyIndex + 1);
				draft.history.push(snapshot(draft.board));
				draft.historyIndex = draft.history.length - 1;
			}
			break;
		}

		case "ERASE_CELL": {
			if (!draft.selectedCell) break;
			if (draft.status !== "playing") break;
			const { x, y } = draft.selectedCell;
			const cell = draft.board[x][y];
			if (cell.prefilled || cell.hinted || !cell.value) break;

			const oldVal = cell.value;
			draft.rowCounts[x][oldVal] -= 1;
			draft.colCounts[y][oldVal] -= 1;
			const squareIdx = Math.floor(x / 3) * 3 + Math.floor(y / 3);
			draft.squareCounts[squareIdx][oldVal] -= 1;

			cell.value = null;
			cell.notes = null;

			draft.conflicts = computeConflicts(
				draft.board,
				draft.rowCounts,
				draft.colCounts,
				draft.squareCounts,
			);
			draft.numberProgress = computeNumberProgress(
				draft.rowCounts,
				draft.colCounts,
				draft.squareCounts,
			);

			draft.history = draft.history.slice(0, draft.historyIndex + 1);
			draft.history.push(snapshot(draft.board));
			draft.historyIndex = draft.history.length - 1;
			break;
		}

		case "TOGGLE_NOTE": {
			if (!draft.selectedCell) break;
			if (draft.status !== "playing") break;
			const { x, y } = draft.selectedCell;
			const cell = draft.board[x][y];
			if (cell.prefilled || cell.value) break;

			if (!cell.notes) cell.notes = new Set<CellValue>();
			if (cell.notes.has(action.payload.value)) {
				cell.notes.delete(action.payload.value);
				if (cell.notes.size === 0) cell.notes = null;
			} else {
				cell.notes.add(action.payload.value);
			}

			draft.history = draft.history.slice(0, draft.historyIndex + 1);
			draft.history.push(snapshot(draft.board));
			draft.historyIndex = draft.history.length - 1;
			break;
		}

		case "HINT": {
			if (!draft.selectedCell) break;
			if (draft.status !== "playing") break;
			// Check if hints are available
			if (draft.remainingHints <= 0) break;

			const { x, y } = draft.selectedCell;
			const cell = draft.board[x][y];
			if (cell.prefilled || cell.value) break;

			// The answer that fits what is on the board now (with the player's own numbers): an older
			// board may have more than one answer, and a hint must not clash with a board the player
			// is solving correctly. When the player's own numbers leave no answer (one of them is
			// wrong), help still puts the puzzle's right number (the owner, 2026-12-03) and shows the
			// player's wrong numbers in red for a moment; it never costs a heart.
			const current = draft.board.map((row) => row.map((c) => c.value ?? 0)) as Board;
			const completion = solveBoard(current);
			const stored = draft.solution?.[x]?.[y];
			draft.hintWrong = [];
			if (!completion) {
				if (!stored) {
					draft.hintBlocked = true;
					break;
				}
				draft.board.forEach((row, r) =>
					row.forEach((c, k) => {
						if (c.value && !c.prefilled && !c.hinted && draft.solution[r]?.[k] && c.value !== draft.solution[r][k]) draft.hintWrong!.push([r, k]);
					}),
				);
				draft.hintFlash = (draft.hintFlash ?? 0) + 1;
			}
			const solutionValue = (completion ? completion[x][y] : stored) as CellValue;
			const oldConflict = draft.conflicts[x][y];

			if (cell.value) {
				const oldVal = cell.value;
				draft.rowCounts[x][oldVal] -= 1;
				draft.colCounts[y][oldVal] -= 1;
				const squareIdx = Math.floor(x / 3) * 3 + Math.floor(y / 3);
				draft.squareCounts[squareIdx][oldVal] -= 1;
				cell.value = null;
				cell.notes = null;
			}

			cell.value = solutionValue;
			cell.notes = null;
			cell.hinted = true;
			draft.rowCounts[x][solutionValue] += 1;
			draft.colCounts[y][solutionValue] += 1;
			const squareIdx = Math.floor(x / 3) * 3 + Math.floor(y / 3);
			draft.squareCounts[squareIdx][solutionValue] += 1;

			draft.conflicts = computeConflicts(
				draft.board,
				draft.rowCounts,
				draft.colCounts,
				draft.squareCounts,
			);
			draft.numberProgress = computeNumberProgress(
				draft.rowCounts,
				draft.colCounts,
				draft.squareCounts,
			);

			// (help never costs a heart, even when its right number clashes with a wrong one of the player's)
			void oldConflict;

			// Decrement hint count
			draft.remainingHints -= 1;

			if (
				draft.status === "playing" &&
				isBoardCompleteAndValid(
					draft.board,
					draft.rowCounts,
					draft.colCounts,
					draft.squareCounts,
				)
			) {
				draft.status = "won";
			}

			draft.history = draft.history.slice(0, draft.historyIndex + 1);
			draft.history.push(snapshot(draft.board));
			draft.historyIndex = draft.history.length - 1;
			break;
		}

		case "UNDO": {
			if (draft.historyIndex > 0) {
				draft.historyIndex -= 1;
				draft.board = keepHints(draft.board, snapshot(draft.history[draft.historyIndex]));
				const { rowCounts, colCounts, squareCounts } = initializeBoard(
					draft.board.map((row) =>
						row.map((cell) => (cell.value ? cell.value : 0)),
					) as Board,
				);
				draft.rowCounts = rowCounts;
				draft.colCounts = colCounts;
				draft.squareCounts = squareCounts;
				draft.conflicts = computeConflicts(
					draft.board,
					rowCounts,
					colCounts,
					squareCounts,
				);
				draft.numberProgress = computeNumberProgress(
					rowCounts,
					colCounts,
					squareCounts,
				);
				// Note: mistakes and hints are NOT decreased on undo – they remain cumulative.
			}
			break;
		}

		case "REDO": {
			if (draft.historyIndex < draft.history.length - 1) {
				draft.historyIndex += 1;
				draft.board = keepHints(draft.board, snapshot(draft.history[draft.historyIndex]));
				const { rowCounts, colCounts, squareCounts } = initializeBoard(
					draft.board.map((row) =>
						row.map((cell) => (cell.value ? cell.value : 0)),
					) as Board,
				);
				draft.rowCounts = rowCounts;
				draft.colCounts = colCounts;
				draft.squareCounts = squareCounts;
				draft.conflicts = computeConflicts(
					draft.board,
					rowCounts,
					colCounts,
					squareCounts,
				);
				draft.numberProgress = computeNumberProgress(
					rowCounts,
					colCounts,
					squareCounts,
				);
			}
			break;
		}

		case "TICK": {
			// Only count down if there is a positive time limit
			if (draft.status === "playing" && draft.timeRemaining > 0) {
				draft.timeRemaining -= 1;
				if (draft.timeRemaining === 0) {
					draft.status = "lost";
				}
			}
			break;
		}

		case "EXIT_TO_MENU": {
			draft.status = "menu";
			draft.paused = false;
			draft.difficulty = null;
			draft.board = [];
			draft.selectedCell = null;
			draft.maxHints = 0;
			draft.remainingHints = 0;
			break;
		}

		// ادامهٔ بازی پس از باخت: شمارندهٔ اشتباه صفر و وضعیت به «playing» بازمی‌گردد
		// (همان پازل حفظ می‌شود؛ کسرِ امتیاز در لایهٔ UI انجام می‌شود)
		case "CONTINUE_AFTER_LOSS": {
			if (draft.status !== "lost") break;
			draft.mistakes = 0;
			draft.status = "playing";
			draft.paused = false;
			if (draft.maxTime > 0 && draft.timeRemaining <= 0) {
				draft.timeRemaining = draft.maxTime;
			}
			break;
		}

		case "RESTORE_GAME": {
			const { savedState } = action.payload;
			draft.solution = savedState.solution;
			draft.board = savedState.board;
			draft.selectedCell = savedState.selectedCell;
			draft.rowCounts = savedState.rowCounts;
			draft.colCounts = savedState.colCounts;
			draft.squareCounts = savedState.squareCounts;
			draft.history = savedState.history;
			draft.historyIndex = savedState.historyIndex;
			draft.difficulty = savedState.difficulty;
			draft.status = savedState.status;
			draft.paused = !!savedState.paused;
			draft.mistakes = savedState.mistakes;
			draft.timeRemaining = savedState.timeRemaining;
			draft.maxTime = savedState.maxTime;
			draft.maxMistakes = savedState.maxMistakes;
			draft.maxHints = savedState.maxHints;
			draft.remainingHints = savedState.remainingHints;
			draft.roundId = savedState.roundId ?? null;
			// The counts come from the cells themselves, never from the save (a stale count would
			// make conflicts, hints and the win check wrong).
			const counts = initializeBoard(draft.board.map((row) => row.map((cell) => cell.value ?? 0)) as Board);
			draft.rowCounts = counts.rowCounts;
			draft.colCounts = counts.colCounts;
			draft.squareCounts = counts.squareCounts;
			draft.conflicts = computeConflicts(
				draft.board,
				draft.rowCounts,
				draft.colCounts,
				draft.squareCounts,
			);
			draft.numberProgress = computeNumberProgress(
				draft.rowCounts,
				draft.colCounts,
				draft.squareCounts,
			);
			break;
		}

		case "UPDATE_CONFIG": {
			const { maxTime, maxMistakes, maxHints, remainingHints } = action.payload;
			if (maxTime !== undefined) {
				draft.maxTime = maxTime;
				// Reset the timer to the new limit (0 means unlimited)
				draft.timeRemaining = maxTime;
			}
			if (maxMistakes !== undefined) draft.maxMistakes = maxMistakes;
			if (maxHints !== undefined) draft.maxHints = maxHints;
			if (remainingHints !== undefined) draft.remainingHints = remainingHints;
			break;
		}

		default:
			break;
	}
}
