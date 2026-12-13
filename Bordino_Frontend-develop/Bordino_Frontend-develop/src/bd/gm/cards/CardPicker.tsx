"use client";

import { useEffect, useMemo, useRef, useState } from "react";

import Link from "next/link";
import { useRouter } from "next/navigation";

import Icon from "../../Icon";
import { LoadState } from "../../ui";
import CreatorShell, { GM } from "../CreatorShell";
import CardPlayer from "./CardPlayer";
import { type CardView, useCardCatalog } from "./api";
import { KINDS, SAMPLE_PHOTOS } from "./kinds";

import "../builder/builder.css";
import "./cards.css";

/** What the demo says for each occasion (a sample person: سارا, from علی). */
const SAMPLE_TITLE: Record<string, string> = {
	birthday: "تولدت مبارک سارا 🎂",
	love: "دوستت دارم سارا",
	anniversary: "سالگردمون مبارک",
	miss: "دلم برات تنگ شده",
	thanks: "ممنونم سارا",
	congrats: "تبریک می‌گم سارا! 🎓",
	yalda: "یلدات مبارک سارا 🍉",
	parents: "مامان، دوستت دارم 💐",
	friend: "سارا، رفیق خوبم",
	sorry: "ببخشید سارا",
};

export function sampleCard(template: string, purpose: string): CardView {
	return {
		template,
		purpose,
		look: "neu",
		to: "سارا",
		from: "علی",
		title: SAMPLE_TITLE[purpose] ?? "برای تو",
		letter: "",
		sign_off: "علی",
		voice_label: "",
		// (a card type is built around photos and a voice: the preview shows ours)
		photos: KINDS[template] ? SAMPLE_PHOTOS.slice(0, template === "scrapbook" ? 5 : 4) : [],
		voice: KINDS[template] ? { url: "data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQAAAAA=", seconds: 12 } : null,
	};
}

/**
 * Step 1 of a card (2026-12-12, after joygram.io's «Pick a template»): the occasion first, then the
 * templates made for it — the chosen one's opening plays by itself in a phone frame — and one button.
 */
export default function CardPicker() {
	const router = useRouter();
	const catalog = useCardCatalog();
	const data = catalog.data?.result;
	const [purpose, setPurpose] = useState<string | null>(null);
	const [template, setTemplate] = useState<string | null>(null);
	useEffect(() => {
		const q = new URLSearchParams(window.location.search);
		setPurpose(q.get("purpose"));
		setTemplate(q.get("template"));
	}, []);
	const p = purpose && data?.purposes.some((x) => x.id === purpose) ? purpose : data?.purposes[0]?.id ?? null;
	const fits = useMemo(() => (data && p ? data.templates.filter((t) => t.purposes.includes(p)) : []), [data, p]);
	const t = fits.find((x) => x.id === template) ?? fits[0] ?? null;
	// the chosen template's chip in view (a phone shows a few of the row at a time)
	const row = useRef<HTMLUListElement>(null);
	useEffect(() => {
		const chip = row.current?.querySelector<HTMLElement>('[aria-checked="true"]');
		const box = row.current;
		if (!chip || !box || box.scrollWidth <= box.clientWidth) return;
		const c = chip.getBoundingClientRect();
		const r = box.getBoundingClientRect();
		if (c.left < r.left || c.right > r.right) box.scrollBy({ left: c.left + c.width / 2 - (r.left + r.width / 2), behavior: "smooth" });
	}, [t?.id, p]);
	// (the choice stays in the address: Back and a reload come back to it)
	useEffect(() => {
		if (!p || !t) return;
		const url = `${GM.cardNew}?purpose=${encodeURIComponent(p)}&template=${encodeURIComponent(t.id)}`;
		if (window.location.pathname + window.location.search !== url) window.history.replaceState(window.history.state, "", url);
	}, [p, t]);
	return (
		<CreatorShell nav="cards" title="کارت پستال تازه" heading={false}>
			<div className="gmq gmc-make">
				<div className="gmq-top">
					<Link className="bd-text-btn" href={GM.cards}>
						<Icon name="arrow-right" /> کارت‌های من
					</Link>
					<p className="gmq-count">قدم ۱ از ۴</p>
				</div>
				<h2 className="gmq-title">یه کارت پستال بساز</h2>
				{!data ? <LoadState loading={catalog.isLoading} error={catalog.error} onRetry={catalog.refetch} /> : null}
				{data ? (
					<>
						<p id="gmc-purpose-label" className="gmc-pick-label">
							برای چه مناسبتی؟
						</p>
						<ul className="gmc-purposes" role="radiogroup" aria-labelledby="gmc-purpose-label">
							{data.purposes.map((x) => (
								<li key={x.id}>
									<button
										type="button"
										role="radio"
										aria-checked={x.id === p}
										className="gmc-purpose"
										onClick={() => {
											setPurpose(x.id);
											setTemplate(null);
										}}
									>
										<span className="gmc-emoji" aria-hidden="true">
											{x.emoji}
										</span>
										{x.label}
									</button>
								</li>
							))}
						</ul>
						<p id="gmc-template-label" className="gmc-pick-label">
							یه قالب انتخاب کن
						</p>
						<ul ref={row} className="gmc-templates" role="radiogroup" aria-labelledby="gmc-template-label">
							{fits.map((x) => (
								<li key={x.id}>
									<button type="button" role="radio" aria-checked={x.id === t?.id} className="gmc-template" onClick={() => setTemplate(x.id)}>
										<span className="gmc-emoji" aria-hidden="true">
											{x.emoji}
										</span>
										{x.name}
									</button>
								</li>
							))}
						</ul>
						{t && p ? (
							<>
								<p className="gmc-about">
									<span className="gmc-badge">{t.voice === "required" ? "با صدای خودت" : "رایگان"}</span> {t.about}
								</p>
								<div className="gmc-phone" aria-label={`نمونهٔ «${t.name}»: این‌جوری باز می‌شه`} role="img">
									<CardPlayer key={`${t.id}-${p}`} card={sampleCard(t.id, p)} mode="demo" />
								</div>
								<div className="gmc-sticky">
									<button type="button" className="bd-action" onClick={() => router.push(GM.cardMake(t.id, p))}>
										همین رو می‌خوام <Icon name="arrow-left" />
									</button>
								</div>
							</>
						) : null}
					</>
				) : null}
			</div>
		</CreatorShell>
	);
}
