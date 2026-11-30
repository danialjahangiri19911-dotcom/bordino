/**
 * The paid 2048 undo (2026-11-30 pricing): 20 coins (the server's «game_2048_undo» price) per undo that
 * really happens, charged ONCE through the existing play-charge ledger. The request id is the id of the
 * history entry being undone, so a double tap, a retry or a reload sends the same id and the server
 * answers with the same charge. The board steps back only after the server said the undo is paid; when
 * the answer is lost, the charge is looked up first (charged → the undo is given; not charged → nothing
 * was taken, the player may simply tap again).
 */
import { WALLET } from "@/api/urls";
import { withAuth } from "@/libs/http/query";
import requester, { isRequestError } from "@/libs/http/requester";

export const UNDO_GAME = "game_2048_undo";

export type UndoCharge =
	| { kind: "paid"; balance: number | null }
	| { kind: "coins"; balance: number | null }
	| { kind: "refused"; message: string }
	| { kind: "unknown" };

type Wrapped<T> = { result?: T } & Partial<T>;
const unwrap = <T,>(d: Wrapped<T>): T => ((d?.result ?? d) as T);

/** Was `requestId` charged? null when the server could not be asked either. */
export async function undoStatus(requestId: string): Promise<{ charged: boolean; balance: number } | null> {
	try {
		const { data } = await withAuth((token) =>
			requester.get<Wrapped<{ charged: boolean; current_amount: number }>>(WALLET.GAME_PLAY_CHARGE_STATUS, {
				params: { request_id: requestId },
				headers: { Authorization: `Bearer ${token}` },
				timeout: 15000,
			}),
		);
		const r = unwrap(data);
		return { charged: !!r.charged, balance: Number(r.current_amount) };
	} catch {
		return null;
	}
}

/** Charges one undo (once per `requestId`), or says why not. */
export async function chargeUndo(requestId: string, price: number): Promise<UndoCharge> {
	try {
		const { data } = await withAuth((token) =>
			requester.post<Wrapped<{ new_amount: number }>>(
				WALLET.GAME_PLAY_CHARGE,
				{ game_name: UNDO_GAME, request_id: requestId },
				{ headers: { Authorization: `Bearer ${token}` }, timeout: 15000 },
			),
		);
		const r = unwrap(data);
		return { kind: "paid", balance: Number.isFinite(Number(r.new_amount)) ? Number(r.new_amount) : null };
	} catch (e) {
		const status = isRequestError(e) ? e.response?.status : undefined;
		// A definite «no» (4xx): nothing was charged. Too few coins is told apart by the balance.
		if (status && status >= 400 && status < 500) {
			const now = await undoStatus(requestId);
			if (now?.charged) return { kind: "paid", balance: now.balance }; // (charged before, answered now as refused)
			if (now && now.balance < price) return { kind: "coins", balance: now.balance };
			const body = isRequestError(e) ? (e.response?.data as { message?: string; detail?: string } | undefined) : undefined;
			return { kind: "refused", message: body?.message || body?.detail || "برگشت یک حرکت انجام نشد." };
		}
		// No answer (network, timeout, server error): was it charged? Only a yes gives the undo.
		const now = await undoStatus(requestId);
		if (now?.charged) return { kind: "paid", balance: now.balance };
		if (now) return { kind: "refused", message: "برگشت انجام نشد و سکه‌ای کم نشد؛ دوباره امتحان کن." };
		return { kind: "unknown" };
	}
}

/** The undo waiting for an answer, kept per account so a reload settles it (never charged twice). */
const pendingKey = (user: string) => `g48-pending-undo:${user}`;
export const pendingUndo = {
	get(user: string): string | null {
		try {
			return localStorage.getItem(pendingKey(user));
		} catch {
			return null;
		}
	},
	set(user: string, requestId: string | null) {
		try {
			if (requestId) localStorage.setItem(pendingKey(user), requestId);
			else localStorage.removeItem(pendingKey(user));
		} catch {
			/* (private mode: the server's idempotency still protects the coins) */
		}
	},
};
