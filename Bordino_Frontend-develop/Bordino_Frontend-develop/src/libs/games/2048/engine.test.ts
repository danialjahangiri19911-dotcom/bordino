import { GameEngine } from "./engine";

describe("2048 has no time limit", () => {
	it("keeps a game going however many seconds pass", () => {
		const engine = new GameEngine();
		engine.startGame();
		for (let i = 0; i < 1000; i++) engine.tick();
		expect(engine.getState().status).toBe("ongoing");
	});

	it("resumes a saved game as it was, even days later", () => {
		const engine = new GameEngine();
		engine.startGame();
		const { timeRemaining: _ignored, ...state } = engine.getState();
		const daysAgo = Date.now() - 3 * 24 * 3600 * 1000;
		engine.hydrate(
			{ ...state, timeRemaining: 0, history: engine.getHistory() } as unknown as Parameters<GameEngine["hydrate"]>[0],
			daysAgo,
		);
		expect(engine.getState().status).toBe("ongoing");
	});
});

/** The paid undo (2026-11-30): exact restore, no undo from a swipe that moved nothing, one id per entry. */
describe("2048 undo", () => {
	// A move that changes the board, committed the way the hook does it (cleanup, new tile, history).
	const play = (engine: GameEngine) => {
		for (const dir of ["left", "right", "up", "down"] as const) {
			const before = JSON.stringify(engine.getState().board);
			engine.move(dir);
			if (JSON.stringify(engine.getState().board) !== before) {
				engine.cleanup();
				engine.addRandomTile();
				engine.updateStatus();
				engine.commitMove();
				return true;
			}
		}
		return false;
	};

	it("restores the board and the score from before the last move, without the tile it spawned", () => {
		const engine = new GameEngine();
		engine.startGame();
		const startKey = engine.currentKey();
		const board = JSON.stringify(engine.getState().board);
		const score = engine.getState().score;
		const tiles = engine.getState().tilesByIds.length;
		expect(play(engine)).toBe(true);
		expect(engine.currentKey()).not.toBe(startKey); // a new entry, a new id
		engine.undo();
		expect(JSON.stringify(engine.getState().board)).toBe(board);
		expect(engine.getState().score).toBe(score);
		expect(engine.getState().tilesByIds.length).toBe(tiles); // the spawned tile is gone
		expect(engine.currentKey()).toBe(startKey);
	});

	it("a swipe that moves nothing creates no undo", () => {
		const engine = new GameEngine();
		engine.startGame();
		const key = engine.currentKey();
		const length = engine.getHistory().length;
		// every direction until one does not move (on a fresh board one usually exists)
		for (const dir of ["left", "right", "up", "down"] as const) {
			const before = JSON.stringify(engine.getState().board);
			engine.move(dir);
			if (JSON.stringify(engine.getState().board) === before) {
				expect(engine.getHistory().length).toBe(length);
				expect(engine.currentKey()).toBe(key);
				return;
			}
			// (it moved: put it back and try the next direction)
			engine.hydrate({ ...engine.getState(), board: JSON.parse(before), history: engine.getHistory() } as unknown as Parameters<GameEngine["hydrate"]>[0], Date.now());
		}
	});

	it("a save from before entry ids gets one per entry", () => {
		const engine = new GameEngine();
		engine.startGame();
		play(engine);
		const history = engine.getHistory().map(({ key: _k, ...entry }) => entry);
		const other = new GameEngine();
		other.hydrate({ ...engine.getState(), timeRemaining: 0, history } as unknown as Parameters<GameEngine["hydrate"]>[0], Date.now());
		expect(other.getHistory().every((h) => typeof h.key === "string" && h.key.length > 5)).toBe(true);
		expect(new Set(other.getHistory().map((h) => h.key)).size).toBe(other.getHistory().length);
	});
});
