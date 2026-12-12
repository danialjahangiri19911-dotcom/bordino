"use client";

import { useEffect } from "react";

import Link from "next/link";

import { lookClass } from "../../appearance";
import Icon from "../../Icon";
import { LoadState } from "../../ui";
import { GM } from "../CreatorShell";
import CardPlayer from "./CardPlayer";
import { useOpenCard } from "./api";

import "./cards.css";

/**
 * A card by its link (2026-12-12): no sign-in, full screen, in the look its maker chose. A closed or
 * unknown link says so, without telling which.
 */
export default function CardOpen({ token }: { token: string }) {
	const q = useOpenCard(token);
	const card = q.data?.result?.card;
	const status = (q.error as { response?: { status?: number } } | null)?.response?.status;
	const gone = status === 404;
	useEffect(() => {
		document.title = card ? `${card.title} | کارت پستال بردینو` : "کارت پستال بردینو";
	}, [card]);
	if (card)
		return (
			<main className={`gmc-page bd-product ${lookClass(card.look)}`} id="main">
				<CardPlayer
					card={card}
					end={
						<Link className="bd-action" href={GM.cardNew}>
							<Icon name="mail" /> تو هم یه کارت بساز
						</Link>
					}
				/>
				<p className="gmc-made-by">ساخته‌شده با بردینو 💌</p>
			</main>
		);
	return (
		<main className="bd-product st-neu gmc-closed" id="main">
			{gone ? (
				<>
					<span style={{ fontSize: 48 }} aria-hidden="true">
						💌
					</span>
					<b>این کارت دیگه باز نمی‌شه</b>
					<p className="bd-muted">لینک اشتباهه یا سازنده‌اش کارت رو بسته.</p>
					<Link className="bd-action" href={GM.cardNew}>
						یه کارت بساز
					</Link>
				</>
			) : (
				<LoadState loading={q.isLoading} error={q.error} onRetry={q.refetch} />
			)}
		</main>
	);
}
