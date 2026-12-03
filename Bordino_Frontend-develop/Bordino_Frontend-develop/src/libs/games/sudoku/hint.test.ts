import { produce } from "immer";

import { countSolutions, makePuzzle, solveBoard } from "./generation";
import { gameReducer } from "./reducer";
import type { Board, CellValue, GameState } from "./types";

/** An old-style board: a real solution with numbers removed until it has a SECOND answer. */
function ambiguousBoard() {
	for (;;) {
		const solution = makePuzzle();
		const puzzle = solution.map((r) => [...r]) as Board;
		const order = Array.from({ length: 81 }, (_, i) => i).sort(() => Math.random() - 0.5);
		for (const i of order) {
			puzzle[Math.floor(i / 9)][i % 9] = 0;
			if (countSolutions(puzzle, 2) === 2) break;
		}
		// The other answer: try a different number in an empty cell until one still solves.
		for (let i = 0; i < 81; i++) {
			const x = Math.floor(i / 9);
			const y = i % 9;
			if (puzzle[x][y]) continue;
			for (let v = 1; v <= 9; v++) {
				if (v === solution[x][y]) continue;
				const tried = puzzle.map((r) => [...r]) as Board;
				tried[x][y] = v as CellValue;
				const other = solveBoard(tried);
				if (other) return { puzzle, solution, other, x, y };
			}
		}
	}
}

function start(puzzle: Board, solution: Board) {
	let s = {
		solution: [], board: [], selectedCell: null, rowCounts: [], colCounts: [], squareCounts: [], history: [], historyIndex: 0,
		difficulty: null, status: "menu", mistakes: 0, timeRemaining: 0, maxTime: 0, maxMistakes: 3, maxHints: 0, remainingHints: 0,
		conflicts: [], numberProgress: [], paused: false,
	} as unknown as GameState;
	const run = (action: unknown) => {
		s = produce(s, (d) => gameReducer(d as GameState, action as never));
	};
	run({ type: "START_GAME", payload: { puzzle, solution, difficulty: "easy", config: { id: "c", game_name: "sudoku", difficulty_level: "easy", timer: 0, max_errors: 3, hint_count: 3, daily_score_limit: 0, is_active: true, action_scores: [] } } });
	return { run, get: () => s };
}

describe("sudoku hints (player report: a board with no correct answer)", () => {
	it("on a board with two answers, a hint follows the answer the player is filling — no clash, no lost life", () => {
		const { puzzle, solution, other, x, y } = ambiguousBoard();
		const g = start(puzzle, solution);
		// The player fills the OTHER answer everywhere except one cell where the two answers differ.
		for (let r = 0; r < 9; r++)
			for (let c = 0; c < 9; c++) {
				if (puzzle[r][c] || (r === x && c === y)) continue;
				g.run({ type: "SELECT_CELL", payload: { x: r, y: c } });
				g.run({ type: "FILL_CELL", payload: { value: other[r][c] } });
			}
		expect(g.get().mistakes).toBe(0);
		g.run({ type: "SELECT_CELL", payload: { x, y } });
		g.run({ type: "HINT" });
		expect(g.get().board[x][y].value).toBe(other[x][y]); // not the stored solution's number
		expect(g.get().mistakes).toBe(0);
		expect(g.get().status).toBe("won");
	});

	it("when the player's numbers fit no answer, help still puts the right number and shows the wrong ones (2026-12-03)", () => {
		const { puzzle, solution, other, x, y } = ambiguousBoard();
		const g = start(puzzle, solution);
		// Two cells from different answers can leave the board unsolvable; find such a pair.
		const empties: [number, number][] = [];
		for (let r = 0; r < 9; r++) for (let c = 0; c < 9; c++) if (!puzzle[r][c] && !(r === x && c === y)) empties.push([r, c]);
		const mix = puzzle.map((r) => [...r]) as Board;
		mix[x][y] = other[x][y];
		let placed: [number, number] | null = null;
		for (const [r, c] of empties) {
			if (other[r][c] === solution[r][c]) continue;
			const t = mix.map((row) => [...row]) as Board;
			t[r][c] = solution[r][c];
			if (!solveBoard(t)) {
				placed = [r, c];
				break;
			}
		}
		if (!placed) return; // this board had no such pair (rare): nothing to check
		g.run({ type: "SELECT_CELL", payload: { x, y } });
		g.run({ type: "FILL_CELL", payload: { value: other[x][y] } });
		g.run({ type: "SELECT_CELL", payload: { x: placed[0], y: placed[1] } });
		g.run({ type: "FILL_CELL", payload: { value: solution[placed[0]][placed[1]] } });
		const before = g.get();
		const target = empties.find(([r, c]) => !(r === placed![0] && c === placed![1]))!;
		g.run({ type: "SELECT_CELL", payload: { x: target[0], y: target[1] } });
		g.run({ type: "HINT" });
		expect(g.get().board[target[0]][target[1]]).toMatchObject({ value: solution[target[0]][target[1]], hinted: true });
		expect(g.get().remainingHints).toBe(before.remainingHints - 1);
		expect(g.get().mistakes).toBe(before.mistakes); // help never costs a heart
		expect(g.get().hintBlocked).toBe(false);
		expect(g.get().hintWrong).toContainEqual([x, y]); // the player's number that differs from the puzzle's answer
	});
});

describe("a «کمک» number is locked (the owner, 2026-12-03)", () => {
	it("cannot be overwritten, erased, noted or undone, and is saved with the board", () => {
		const solution = makePuzzle();
		const puzzle = solution.map((r) => [...r]) as Board;
		// two empty cells: the help one, and one the player fills first (so there is something to undo)
		puzzle[0][0] = 0;
		puzzle[0][1] = 0;
		const g = start(puzzle, solution);
		g.run({ type: "SELECT_CELL", payload: { x: 0, y: 1 } });
		g.run({ type: "FILL_CELL", payload: { value: solution[0][1] } });
		g.run({ type: "SELECT_CELL", payload: { x: 0, y: 0 } });
		g.run({ type: "HINT" });
		const right = solution[0][0];
		expect(g.get().board[0][0]).toMatchObject({ value: right, hinted: true });
		const other = (((right as number) % 9) + 1) as CellValue;
		g.run({ type: "FILL_CELL", payload: { value: other } });
		expect(g.get().board[0][0].value).toBe(right);
		g.run({ type: "ERASE_CELL" });
		expect(g.get().board[0][0].value).toBe(right);
		g.run({ type: "TOGGLE_NOTE", payload: { value: other } });
		expect(g.get().board[0][0].notes).toBeNull();
		// undo goes back past the hint: the player's own number goes, the help number stays
		g.run({ type: "UNDO" });
		g.run({ type: "UNDO" });
		expect(g.get().board[0][1].value).toBeNull();
		expect(g.get().board[0][0]).toMatchObject({ value: right, hinted: true });
		expect(g.get().rowCounts[0][right as number]).toBe(1);
		g.run({ type: "REDO" });
		expect(g.get().board[0][0]).toMatchObject({ value: right, hinted: true });
	});

	it("keeps its lock through saving and loading", async () => {
		const { serializeGameState, deserializeGameState } = await import("./storage");
		const solution = makePuzzle();
		const puzzle = solution.map((r) => [...r]) as Board;
		puzzle[4][4] = 0;
		const g = start(puzzle, solution);
		g.run({ type: "SELECT_CELL", payload: { x: 4, y: 4 } });
		g.run({ type: "HINT" });
		const back = deserializeGameState(JSON.parse(JSON.stringify(serializeGameState(g.get()))));
		expect(back.board[4][4]).toMatchObject({ value: solution[4][4], hinted: true });
	});
});

describe("help on a board the player made unsolvable (the owner, 2026-12-03)", () => {
	it("puts the puzzle's right number, marks the player's wrong numbers, costs no heart", () => {
		const solution = makePuzzle();
		const puzzle = solution.map((r) => [...r]) as Board;
		puzzle[0][0] = 0;
		puzzle[0][1] = 0;
		puzzle[8][8] = 0;
		const g = start(puzzle, solution);
		// the player swaps the two numbers of row 0 (no clash in the row, but the board has no answer now)
		g.run({ type: "SELECT_CELL", payload: { x: 0, y: 0 } });
		g.run({ type: "FILL_CELL", payload: { value: solution[0][1] } });
		g.run({ type: "SELECT_CELL", payload: { x: 0, y: 1 } });
		g.run({ type: "FILL_CELL", payload: { value: solution[0][0] } });
		const hearts = g.get().mistakes;
		g.run({ type: "SELECT_CELL", payload: { x: 8, y: 8 } });
		g.run({ type: "HINT" });
		const s = g.get();
		expect(s.board[8][8]).toMatchObject({ value: solution[8][8], hinted: true });
		expect(s.hintBlocked).toBe(false);
		expect(s.hintWrong).toEqual(expect.arrayContaining([[0, 0], [0, 1]]));
		expect(s.mistakes).toBe(hearts);
		// the red marks go with the next move
		g.run({ type: "SELECT_CELL", payload: { x: 0, y: 0 } });
		g.run({ type: "ERASE_CELL" });
		expect(g.get().hintWrong).toEqual([]);
	});
});
