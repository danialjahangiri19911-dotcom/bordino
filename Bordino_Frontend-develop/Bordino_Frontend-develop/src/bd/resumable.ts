"use client";

import { useEffect, useState } from "react";

import { get } from "idb-keyval";

import type { GameEntry } from "./games";
import type { ChickenConfig } from "@/api/games/chicken/types";
import { CHICKEN } from "@/api/urls";
import type { ResponseApiData } from "@/libs/http/interfaces";
import useQuery from "@/libs/http/query";
import { hokmMatchGoing } from "./hokm/save";
import { currentUserId } from "@/libs/stores/authStore";

/**
 * Games this player can CONTINUE without paying again (2026-11-28: the catalog said «ورودی ۲٬۰۰۰ سکه»
 * and the video offer showed the fee and the balance, though opening 2048 only resumed a game paid
 * for earlier). Each game's own save, read where the game itself reads it:
 * - 2048: the board in IndexedDB (gameState:<user>), still «ongoing»;
 * - Sudoku: the store «sudoku-evolved-storage», this user's, still «playing» (a lost board costs to go on);
 * - Spy: the module's saved game («bordino-spy-v1» → game, not finished);
 * - Chicken: a round still open on the server (its bet already placed);
 * - «حکم»: this account's match (bordino-hokm.round.v1:<key>), not finished.
 * Dowr and Pantomime lose a game on leaving; Crash rounds run on without the player.
 */
export type Resumable = Partial<Record<GameEntry["id"], true>>;

export async function readDevice(): Promise<Resumable> {
	const out: Resumable = {};
	const me = currentUserId();
	try {
		const g = await get<{ status?: string }>(`gameState:${me}`);
		if (g?.status === "ongoing") out.game2048 = true;
	} catch {
		// (no IndexedDB here: nothing to resume)
	}
	try {
		const s = JSON.parse(localStorage.getItem("sudoku-evolved-storage") ?? "null")?.state;
		if (s?.owner === me && s?.gameState?.status === "playing") out.sudoku = true;
	} catch {
		// unreadable: nothing to resume
	}
	try {
		const spy = JSON.parse(localStorage.getItem("bordino-spy-v1") ?? "null");
		if (spy?.game && !spy.game.result) out.spy = true;
	} catch {
		// unreadable: nothing to resume
	}
	// «حکم»: this account's match on this device, still going (2026-12-05)
	if (hokmMatchGoing(me)) out.hokm = true;
	return out;
}

export function useResumable(): Resumable {
	const [device, setDevice] = useState<Resumable>({});
	const chicken = useQuery<ResponseApiData<ChickenConfig>>({ url: CHICKEN.CONFIG, headers: true });
	useEffect(() => {
		let alive = true;
		const read = () => void readDevice().then((r) => alive && setDevice(r));
		read();
		// (a game finished or started in another tab, or after coming back to the app)
		window.addEventListener("focus", read);
		return () => {
			alive = false;
			window.removeEventListener("focus", read);
		};
	}, []);
	return chicken.data?.result?.active_round ? { ...device, chicken: true } : device;
}
