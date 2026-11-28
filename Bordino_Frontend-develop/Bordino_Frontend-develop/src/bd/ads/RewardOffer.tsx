"use client";

import { useEffect, useState } from "react";

import Icon from "../Icon";
import { useBackHandler } from "../back";
import { fa } from "../format";
import { type AdOffer, type AdSession, LATE_CONFIRMATION, awaitingConfirmation, claimAd, startAd, traceClaim } from "./api";
import { AD_PLAYERS } from "./players";
import { useQueryClient } from "@tanstack/react-query";

import { gameErrorMessage } from "@/api/games/request";

interface Props {
	offer: AdOffer;
	/** The game the player picked (its name, and the placement reported to the server). */
	gameName: string;
	placement: string;
	/** Start the game (always the end of this flow, rewarded or not). */
	onPlay: () => void;
	/** Back / tap outside: stay on the game list. */
	onCancel: () => void;
	/** Not enough coins for the game's entry fee: «خرید سکه» replaces «ادامه بدون تماشای ویدیو». */
	onBuyCoins?: () => void;
	/** What the game costs to start (a fee, or the bet games' smallest bet) and the balance now. */
	entry?: { cost: number; kind: "fee" | "bet"; balance: number | null } | null;
	/** The balance is being read: «ادامه» waits for it. */
	checking?: boolean;
	/** A paid game of this one is waiting: continuing it is free (no fee line, no «خرید سکه»). */
	resume?: boolean;
}

type Step =
	| { kind: "offer" }
	| { kind: "starting" }
	| { kind: "playing"; session: AdSession }
	| { kind: "claiming"; session: AdSession }
	| { kind: "rewarded"; points: number }
	| { kind: "failed"; message: string }
	| { kind: "late" };

/**
 * Before a game: «تماشای ویدیو و دریافت X سکه» or «ادامه بدون تماشای ویدیو». The game opens only
 * after this flow ends, never behind it. The points come from the server, after it accepts the view.
 */
export default function RewardOffer({ offer, gameName, placement, onPlay, onCancel, onBuyCoins, entry, checking = false, resume = false }: Readonly<Props>) {
	const queryClient = useQueryClient();
	const [step, setStep] = useState<Step>({ kind: "offer" });

	useBackHandler(step.kind === "offer" || step.kind === "failed" || step.kind === "late", step.kind === "offer" ? onCancel : onPlay);

	useEffect(() => {
		if (step.kind !== "rewarded") return;
		const t = window.setTimeout(onPlay, 1400);
		return () => window.clearTimeout(t);
	}, [step, onPlay]);

	const watch = async () => {
		setStep({ kind: "starting" });
		try {
			setStep({ kind: "playing", session: await startAd(placement) });
		} catch (e) {
			setStep({ kind: "failed", message: gameErrorMessage(e) });
		}
	};

	const claim = async (session: AdSession) => {
		setStep({ kind: "claiming", session });
		const started = Date.now();
		try {
			const result = await claimAd(session.session_id);
			traceClaim(session.session_id, started, { points: result.reward_points, already: result.already_rewarded });
			// Balances everywhere (header, wallet) show the new points.
			void queryClient.invalidateQueries();
			setStep({ kind: "rewarded", points: result.reward_points });
		} catch (e) {
			traceClaim(session.session_id, started, null, e);
			setStep(awaitingConfirmation(e) ? { kind: "late" } : { kind: "failed", message: gameErrorMessage(e) });
		}
	};

	if (step.kind === "playing") {
		const Player = AD_PLAYERS[step.session.provider] ?? AD_PLAYERS.demo;
		return <Player session={step.session} onWatched={() => void claim(step.session)} onAbort={onPlay} />;
	}

	const seconds = offer.creative.seconds;
	return (
		<div className="bd-sheet-backdrop" role="presentation" onClick={(e) => step.kind === "offer" && e.target === e.currentTarget && onCancel()}>
			<div className="bd-sheet bd-reward" role="dialog" aria-modal="true" aria-labelledby="reward-title">
				{step.kind === "rewarded" ? (
					<div className="bd-reward-done" role="status">
						<span className="bd-reward-coin">
							<Icon name="check" />
						</span>
						<b id="reward-title">
							<bdi dir="ltr">+{fa(step.points)}</bdi> سکه
						</b>
						<p>به کیفت اضافه شد. بریم سراغ {gameName}…</p>
					</div>
				) : step.kind === "late" ? (
					<>
						<span className="bd-reward-coin" aria-hidden="true">
							<Icon name="hourglass" />
						</span>
						<p className="bd-reward-heading" id="reward-title">
							در انتظار تأیید ادیوری
						</p>
						<p className="bd-reward-text" role="status">
							{LATE_CONFIRMATION}
						</p>
						<button type="button" className="bd-sheet-item bd-reward-main" autoFocus onClick={onPlay}>
							<Icon name="play" /> رفتن به {gameName}
						</button>
					</>
				) : step.kind === "failed" ? (
					<>
						<p className="bd-sheet-title" id="reward-title">
							جایزه داده نشد
						</p>
						<p className="bd-reward-text">{step.message}</p>
						<button type="button" className="bd-sheet-item bd-reward-main" autoFocus onClick={onPlay}>
							<Icon name="play" /> رفتن به {gameName}
						</button>
					</>
				) : (
					<>
						<span className="bd-reward-coin" aria-hidden="true">
							<Icon name="coins" />
						</span>
						<p className="bd-reward-heading" id="reward-title">
							قبل از {gameName}، سکه بگیر!
						</p>
						<p className="bd-reward-text">
							{seconds ? `یک ویدیوی کوتاه (${fa(seconds)} ثانیه) ببین` : "یک ویدیوی کوتاه ببین"} و {fa(offer.reward_points)} سکه بگیر.
						</p>
						{resume ? (
							<p className="bd-reward-fee">بازی قبلی‌ات منتظر است؛ ادامه دادنش رایگان است و ورودی دوباره کم نمی‌شود.</p>
						) : entry && entry.cost > 0 ? (
							<p className="bd-reward-fee">
								{entry.kind === "fee" ? `هزینهٔ ورود ${gameName}: ${fa(entry.cost)} سکه` : `کمترین شرط هر دست: ${fa(entry.cost)} سکه`}
								{entry.balance !== null ? ` · موجودی تو: ${fa(entry.balance)} سکه` : ""}
							</p>
						) : checking ? (
							<p className="bd-reward-fee">در حال بررسی موجودی…</p>
						) : null}
						<button
							type="button"
							className="bd-sheet-item bd-reward-main"
							autoFocus
							disabled={step.kind !== "offer"}
							onClick={() => void watch()}
						>
							{step.kind === "offer" ? <Icon name="play" /> : <Icon name="loader-circle" className="bd-spin" />}
							{step.kind === "claiming" ? "در حال ثبت جایزه…" : `تماشای ویدیو و دریافت ${fa(offer.reward_points)} سکه`}
						</button>
						{onBuyCoins ? (
							<button type="button" className="bd-sheet-item bd-sheet-cancel" disabled={step.kind !== "offer"} onClick={onBuyCoins}>
								<Icon name="coins" /> خرید سکه
							</button>
						) : (
							<button type="button" className="bd-sheet-item bd-sheet-cancel" disabled={step.kind !== "offer" || checking} onClick={onPlay}>
								{resume ? "ادامهٔ بازی قبلی بدون ویدیو" : <>ادامه بدون تماشای ویدیو{entry?.kind === "fee" && entry.cost > 0 ? ` (${fa(entry.cost)} سکه)` : ""}</>}
							</button>
						)}
						<small className="bd-reward-left">امروز {fa(offer.remaining_today)} ویدیوی جایزه‌دار دیگر داری.</small>
					</>
				)}
			</div>
		</div>
	);
}
