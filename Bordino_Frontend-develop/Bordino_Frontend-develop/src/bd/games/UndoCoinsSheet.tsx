"use client";

import { styleClass, useBdStyle } from "../appearance";
import { useState } from "react";

import { useQueryClient } from "@tanstack/react-query";

import Icon from "../Icon";
import { type AdSession, awaitingConfirmation, claimAd, startAd, traceClaim, usePlayableAdOffer } from "../ads/api";
import { AD_PLAYERS } from "../ads/players";
import { useBackHandler } from "../back";
import { fa } from "../format";

/** The rewarded-video messages (2026-11-30 pricing). */
export const AD_MESSAGES = {
	success: (coins: number) => `${fa(coins)} سکه به کیف پولت اضافه شد.`,
	pending: "ویدیو ثبت شد. بعد از تأیید، سکه‌ها به کیف پولت اضافه می‌شن.",
	unavailable: "الان ویدیویی در دسترس نیست. می‌تونی بازی رو ادامه بدی.",
	limit: (n: number) => `امروز هر ${fa(n)} ویدیوی جایزه‌دار رو دیدی.`,
};

type Step = { kind: "offer" } | { kind: "starting" } | { kind: "playing"; session: AdSession } | { kind: "claiming" } | { kind: "done"; text: string };

/**
 * Not enough coins for a paid undo (2026-11-30): «ادامه بازی» (free play goes on), and — only when this
 * device can play a rewarded video and today's five are not used up — «تماشای ویدیو و دریافت ۲۰ سکه».
 * The video only credits the wallet through the server's verified flow: it never spends the coins and
 * never undoes a move; the player taps «برگشت یک حرکت» when ready.
 */
export default function UndoCoinsSheet({ price, onClose, dailyLimit = 5 }: { price: number; onClose: () => void; dailyLimit?: number }) {
	const queryClient = useQueryClient();
	const { offer, isLoading } = usePlayableAdOffer();
	const [step, setStep] = useState<Step>({ kind: "offer" });
	const look = styleClass(useBdStyle());
	useBackHandler(step.kind !== "playing", onClose);

	const watch = async () => {
		setStep({ kind: "starting" });
		try {
			setStep({ kind: "playing", session: await startAd("game_2048_undo") });
		} catch {
			setStep({ kind: "done", text: AD_MESSAGES.unavailable });
		}
	};
	const claim = async (session: AdSession) => {
		setStep({ kind: "claiming" });
		const started = Date.now();
		try {
			const result = await claimAd(session.session_id);
			traceClaim(session.session_id, started, { points: result.reward_points, already: result.already_rewarded });
			void queryClient.invalidateQueries(); // the balance everywhere
			setStep({ kind: "done", text: AD_MESSAGES.success(result.reward_points) });
		} catch (e) {
			traceClaim(session.session_id, started, null, e);
			setStep({ kind: "done", text: awaitingConfirmation(e) ? AD_MESSAGES.pending : AD_MESSAGES.unavailable });
		}
	};

	if (step.kind === "playing") {
		const Player = AD_PLAYERS[step.session.provider] ?? AD_PLAYERS.demo;
		return <Player session={step.session} onWatched={() => void claim(step.session)} onAbort={() => setStep({ kind: "done", text: AD_MESSAGES.unavailable })} />;
	}

	// The video choice: only when the server offers one AND this device can play it.
	const limitReached = !!offer && !offer.available && offer.remaining_today === 0;
	const video = !!offer?.available;
	// (its own palette layer: the 2048 page is not inside the app's «bd-product» frame)
	return (
		<div className={`bd-product bd-sheet-layer ${look}`}>
		<div className="bd-sheet-backdrop" role="presentation" onClick={(e) => e.target === e.currentTarget && step.kind !== "claiming" && onClose()}>
			<div className="bd-sheet bd-reward g48-coins-sheet" role="dialog" aria-modal="true" aria-labelledby="undo-coins-title">
				<span className="bd-reward-coin" aria-hidden="true">
					<Icon name={step.kind === "done" ? "check" : "coins"} />
				</span>
				<p className="bd-reward-heading" id="undo-coins-title">
					{step.kind === "done" ? "ویدیو" : "سکه کافی نیست"}
				</p>
				<p className="bd-reward-text" role="status">
					{step.kind === "done" ? step.text : `برای برگشت یک حرکت، ${fa(price)} سکه لازم داری. می‌تونی بازی رو رایگان ادامه بدی.`}
				</p>
				{step.kind !== "done" && limitReached ? <p className="bd-reward-fee">{AD_MESSAGES.limit(dailyLimit)}</p> : null}
				{step.kind !== "done" && video ? (
					<button type="button" className="bd-sheet-item bd-reward-main" disabled={step.kind !== "offer"} onClick={() => void watch()}>
						{step.kind === "offer" ? <Icon name="play" /> : <Icon name="loader-circle" className="bd-spin" />}
						{step.kind === "claiming" ? "در حال ثبت جایزه…" : `تماشای ویدیو و دریافت ${fa(offer?.reward_points ?? 0)} سکه`}
					</button>
				) : null}
				{step.kind === "offer" && !isLoading && !video && !limitReached ? <p className="bd-reward-fee">{AD_MESSAGES.unavailable}</p> : null}
				<button type="button" className="bd-sheet-item bd-sheet-cancel" autoFocus disabled={step.kind === "claiming" || step.kind === "starting"} onClick={onClose}>
					ادامه بازی
				</button>
				{step.kind !== "done" && video ? <small className="bd-reward-left">امروز {fa(offer?.remaining_today ?? 0)} ویدیوی جایزه‌دار دیگر داری.</small> : null}
			</div>
		</div>
		</div>
	);
}
