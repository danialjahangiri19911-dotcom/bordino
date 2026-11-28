import { readDevice } from "./resumable";

jest.mock("idb-keyval", () => ({ get: jest.fn().mockResolvedValue(undefined) }));
jest.mock("@/libs/stores/authStore", () => ({ currentUserId: () => "u1" }));

describe("games that can be continued for free", () => {
	beforeEach(() => localStorage.clear());

	it("a Sudoku game this player is still playing, and an unfinished Spy game", async () => {
		localStorage.setItem("sudoku-evolved-storage", JSON.stringify({ state: { owner: "u1", gameState: { status: "playing" } }, version: 0 }));
		localStorage.setItem("bordino-spy-v1", JSON.stringify({ version: 1, game: { phase: "talk" } }));
		expect(await readDevice()).toEqual({ sudoku: true, spy: true });
	});

	it("never another player's Sudoku, a lost board, or a finished Spy game", async () => {
		localStorage.setItem("sudoku-evolved-storage", JSON.stringify({ state: { owner: "u2", gameState: { status: "playing" } } }));
		localStorage.setItem("bordino-spy-v1", JSON.stringify({ game: { result: { winner: "x" } } }));
		expect(await readDevice()).toEqual({});
		localStorage.setItem("sudoku-evolved-storage", JSON.stringify({ state: { owner: "u1", gameState: { status: "lost" } } }));
		expect(await readDevice()).toEqual({});
	});

	it("a 2048 board still going", async () => {
		const { get } = jest.requireMock("idb-keyval") as { get: jest.Mock };
		get.mockResolvedValueOnce({ status: "ongoing" });
		expect(await readDevice()).toEqual({ game2048: true });
		get.mockResolvedValueOnce({ status: "lost" });
		expect(await readDevice()).toEqual({});
	});
});
