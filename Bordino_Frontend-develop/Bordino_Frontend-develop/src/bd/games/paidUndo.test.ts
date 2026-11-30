import { chargeUndo } from "./paidUndo";

// The server, as the tests set it: the charge answer and the status lookup.
let post: () => Promise<unknown>;
let get: () => Promise<unknown>;
const posts: Record<string, unknown>[] = [];
jest.mock("@/libs/http/query", () => ({ withAuth: (send: (token: string) => unknown) => send("t") }));
jest.mock("@/libs/http/requester", () => ({
	__esModule: true,
	isRequestError: (e: { isAxiosError?: boolean }) => !!e?.isAxiosError,
	default: {
		post: (_url: string, body: Record<string, unknown>) => (posts.push(body), post()),
		get: () => get(),
	},
}));
const httpError = (status?: number) => Object.assign(new Error("x"), { isAxiosError: true, response: status ? { status, data: {} } : undefined });

describe("paid 2048 undo", () => {
	beforeEach(() => (posts.length = 0));

	it("pays once with the entry's id and returns the new balance (60 → 40)", async () => {
		post = async () => ({ data: { result: { new_amount: 40 } } });
		expect(await chargeUndo("entry-1", 20)).toEqual({ kind: "paid", balance: 40 });
		expect(posts[0]).toEqual({ game_name: "game_2048_undo", request_id: "entry-1" });
	});

	it("too few coins: no undo, the coins case", async () => {
		post = async () => Promise.reject(httpError(400));
		get = async () => ({ data: { result: { charged: false, current_amount: 10 } } });
		expect(await chargeUndo("entry-2", 20)).toEqual({ kind: "coins", balance: 10 });
	});

	it("a lost answer that WAS charged gives the undo (never a second charge)", async () => {
		post = async () => Promise.reject(httpError());
		get = async () => ({ data: { result: { charged: true, current_amount: 40 } } });
		expect(await chargeUndo("entry-3", 20)).toEqual({ kind: "paid", balance: 40 });
	});

	it("a lost answer that was NOT charged: no undo, nothing taken", async () => {
		post = async () => Promise.reject(httpError(502));
		get = async () => ({ data: { result: { charged: false, current_amount: 60 } } });
		expect((await chargeUndo("entry-4", 20)).kind).toBe("refused");
	});

	it("no answer and no way to ask: unknown (kept, retried with the same id)", async () => {
		post = async () => Promise.reject(httpError());
		get = async () => Promise.reject(httpError());
		expect(await chargeUndo("entry-5", 20)).toEqual({ kind: "unknown" });
	});
});
