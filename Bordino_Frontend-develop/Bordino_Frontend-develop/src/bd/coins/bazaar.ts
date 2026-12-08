"use client";

import { useEffect, useState } from "react";

import { type CoinPurchase } from "./api";

import { call } from "@/api/games/request";

/**
 * Coins in the copy of the app installed from Cafe Bazaar (2026-12-08). Bazaar's rule: a digital item
 * sold inside the app is paid on Bazaar's page. The app's BazaarBilling plugin (Bordino_Mobile, app
 * 1.7+) pays; our server checks Bazaar's signature and credits the coins once (coins/bazaar/verify/);
 * only then is the purchase consumed. A purchase the app could not finish (closed in between) stays
 * unconsumed in Bazaar and is settled the next time the coin shop opens.
 */
export interface BazaarPurchase {
	productId: string;
	purchaseToken: string;
	orderId: string;
	originalJson: string;
	signature: string;
}

interface BazaarPlugin {
	available(): Promise<{ available: boolean }>;
	purchase(o: { productId: string; payload: string }): Promise<BazaarPurchase>;
	consume(o: { purchaseToken: string }): Promise<void>;
	pending(): Promise<{ purchases: BazaarPurchase[] }>;
}

const plugin = (): BazaarPlugin | null =>
	typeof window === "undefined" ? null : ((window as unknown as { Capacitor?: { Plugins?: { BazaarBilling?: BazaarPlugin } } }).Capacitor?.Plugins?.BazaarBilling ?? null);

/** This is the Bazaar copy of the app (its user agent ends «Bazaar»): coins are paid through Bazaar. */
export const bazaarCopy = () => typeof navigator !== "undefined" && /BordinoApp\/[\d.]+ Bazaar/.test(navigator.userAgent);

/** The Bazaar product of a package. */
export const bazaarProduct = (coins: number) => `coins_${coins}`;

/** The plugin, waited for (the bridge can come up a moment after the page): null outside the Bazaar
 * copy, or in a Bazaar copy too old to have it (1.6). `ready` tells «still looking» from «none». */
export function useBazaar(): { pay: BazaarPlugin | null; ready: boolean } {
	const [state, setState] = useState<{ pay: BazaarPlugin | null; ready: boolean }>(() => ({ pay: plugin(), ready: !bazaarCopy() || !!plugin() }));
	useEffect(() => {
		if (state.ready) return undefined;
		let tries = 0;
		const t = window.setInterval(() => {
			const found = plugin();
			if (found || ++tries >= 20) {
				window.clearInterval(t);
				setState({ pay: found, ready: true });
			}
		}, 250);
		return () => window.clearInterval(t);
	}, [state.ready]);
	return state;
}

const confirmOnServer = (p: BazaarPurchase) => call<CoinPurchase>("post", "coins/bazaar/verify/", { original_json: p.originalJson, signature: p.signature });

/** Credited on our server, then consumed in Bazaar (a failed consume is retried by settlePending). */
async function settle(pay: BazaarPlugin, p: BazaarPurchase): Promise<CoinPurchase> {
	const purchase = await confirmOnServer(p);
	try {
		await pay.consume({ purchaseToken: p.purchaseToken });
	} catch {
		// credited already: the next settlePending consumes it (the server answers the same record)
	}
	return purchase;
}

/** Pays a package on Bazaar's page and credits it. Rejects with code «cancelled» when the player backs out. */
export async function buyOnBazaar(pay: BazaarPlugin, coins: number, payload: string): Promise<CoinPurchase> {
	const p = await pay.purchase({ productId: bazaarProduct(coins), payload });
	return settle(pay, p);
}

/** Purchases paid but not finished (the app closed in between): credited and consumed now. */
export async function settlePending(pay: BazaarPlugin): Promise<CoinPurchase[]> {
	const { purchases } = await pay.pending();
	const done: CoinPurchase[] = [];
	for (const p of purchases ?? []) {
		if (!/^coins_\d+$/.test(p.productId)) continue;
		try {
			done.push(await settle(pay, p));
		} catch {
			// not ours / not valid: left for support
		}
	}
	return done;
}

/** A plugin rejection's code («cancelled», «unavailable», …). */
export const bazaarCode = (e: unknown) => (e && typeof e === "object" && "code" in e ? String((e as { code: unknown }).code) : "");
