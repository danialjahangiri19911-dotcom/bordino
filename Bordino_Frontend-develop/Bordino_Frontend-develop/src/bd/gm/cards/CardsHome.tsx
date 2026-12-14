"use client";

import Link from "next/link";

import Icon from "../../Icon";
import { fa } from "../../format";
import { LoadState } from "../../ui";
import CreatorShell, { GM } from "../CreatorShell";
import { useCardCatalog, useMyCards } from "./api";

import "./cards.css";

/** «کارت پستال» (2026-12-12): my cards — who each is for, whether it has been opened — and a new one. */
export default function CardsHome() {
	const cards = useMyCards();
	const catalog = useCardCatalog();
	const list = cards.data?.result?.cards ?? [];
	const emoji = (id: string) => catalog.data?.result?.templates.find((t) => t.id === id)?.emoji ?? "💌";
	const purpose = (id: string) => catalog.data?.result?.purposes.find((p) => p.id === id)?.label ?? "";
	return (
		<CreatorShell nav="cards" title="کارت پستال">
			<div className="gmc-make">
				<div className="gmq-top">
					<p className="bd-muted gmq-lead">یه کارت که با یه لینک باز می‌شه: یه بازکردن قشنگ، پیامت، عکس‌ها و صدای خودت.</p>
				</div>
				<Link href={GM.cardNew} className="bd-action gmq-go">
					<Icon name="plus" /> کارت تازه بساز
				</Link>
				{cards.isLoading || cards.error ? <LoadState loading={cards.isLoading} error={cards.error} onRetry={cards.refetch} /> : null}
				{cards.data && !list.length ? (
					<div className="gmc-empty">
						<span className="gmc-emoji" aria-hidden="true">
							💌
						</span>
						<b>هنوز کارتی نساختی</b>
						<p className="bd-muted gmq-lead">مناسبت رو انتخاب کن، یه قالب، اسمش و چند تا عکس؛ تو یه دقیقه آماده‌ست.</p>
					</div>
				) : null}
				{list.length ? (
					<ul className="gmc-list" aria-label="کارت‌های من">
						{list.map((c) => (
							<li key={c.id}>
								<Link href={GM.card(c.id)} className="gmc-item">
									<span className="gmc-emoji" aria-hidden="true">
										{emoji(c.template)}
									</span>
									<span className="gmc-item-main">
										<b>برای {c.card.to}</b>
										<small>
											{purpose(c.purpose)} · {new Date(c.create_time).toLocaleDateString("fa-IR", { month: "long", day: "numeric" })}
										</small>
									</span>
									{c.link !== "on" ? (
										<small className="gmc-link-badge" data-link={c.link}>
											{c.link === "off" ? "لینک خاموش" : "تموم شده"}
										</small>
									) : c.first_opened_at ? (
										<small className="gmc-opened">
											<Icon name="eye" /> باز شد{c.opens > 1 ? ` (${fa(c.opens)} بار)` : ""}
										</small>
									) : (
										<small className="bd-muted">هنوز باز نشده</small>
									)}
								</Link>
							</li>
						))}
					</ul>
				) : null}
			</div>
		</CreatorShell>
	);
}
