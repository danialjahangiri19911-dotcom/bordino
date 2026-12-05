/**
 * Where «حکم» keeps a player's match on this device (public/bd/hokm/ui.js: «bordino-hokm.round.v1:<key>»,
 * the key a short hash of the signed-in user, so each account on a shared phone has its own match).
 * Shared by the game's page (it hands the key to the game) and the game list (a match still going is
 * continued for free: resumable.ts).
 */

/** A short, stable name for the account (FNV-1a, base 36): the game only needs to tell accounts apart. */
export function playerKey(id: unknown): string {
	const text = String(id ?? "");
	if (!text) return "";
	let h = 0x811c9dc5;
	for (let i = 0; i < text.length; i++) {
		h ^= text.charCodeAt(i);
		h = Math.imul(h, 0x01000193) >>> 0;
	}
	return h.toString(36);
}

/** This account's match is still being played (not over): continuing it costs nothing. */
export function hokmMatchGoing(userId: unknown): boolean {
	const key = playerKey(userId);
	if (!key) return false;
	try {
		const s = JSON.parse(localStorage.getItem(`bordino-hokm.round.v1:${key}`) ?? "null");
		return !!s && Array.isArray(s.hands) && typeof s.phase === "string" && s.phase !== "finished";
	} catch {
		return false;
	}
}
