"use client";

import { useEffect, useRef } from "react";

import Link from "next/link";

import Icon from "../Icon";
import { rememberDestination } from "../afterLogin";
import { useBdStyle } from "../appearance";
import { GAMES } from "../games";
import { priceLines, useGamePrices } from "../gamePrices";
import { fa } from "../format";
import { R } from "../ui";
import { LANDING_GAMES, type LandingGame, landingShot } from "./games";

/**
 * The games carousel (the café menu site's template swiper, caffemenu apps/web ThemeSwiper, 2026-12-10):
 * it moves one card at a time by itself, loops forever, can be swiped, and the card nearest the middle
 * is the biggest. Cards are rendered three times; when the scroll leaves the middle copy it jumps back by
 * one copy (the copies are identical, so the jump is invisible). Only the middle copy is reachable by
 * keyboard and screen readers. Each card opens its game's section below (#<id>).
 */
const LOOP = [0, 1, 2].flatMap((copy) => LANDING_GAMES.map((game) => ({ game, copy })));

function GameSwiper() {
	const style = useBdStyle();
	const ref = useRef<HTMLDivElement>(null);
	useEffect(() => {
		const el = ref.current;
		if (!el) return;
		const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
		const copyW = () => el.scrollWidth / 3;
		const paint = () => {
			const box = el.getBoundingClientRect();
			const mid = box.left + box.width / 2;
			const half = box.width / 2 || 1;
			el.querySelectorAll<HTMLElement>("[data-card]").forEach((card) => {
				const r = card.getBoundingClientRect();
				const ratio = Math.min(Math.abs(r.left + r.width / 2 - mid) / half, 1);
				card.style.transform = `scale(${(1.06 - ratio * 0.24).toFixed(3)})`;
				card.style.zIndex = String(Math.round((1 - ratio) * 10));
				card.style.opacity = (1 - ratio * 0.35).toFixed(3);
			});
		};
		const start = requestAnimationFrame(() => {
			el.scrollLeft = copyW();
			paint();
		});
		let raf = 0;
		let settle: ReturnType<typeof setTimeout> | undefined;
		const normalize = () => {
			const w = copyW();
			if (!w) return;
			if (el.scrollLeft >= w * 2) el.scrollLeft -= w;
			else if (el.scrollLeft < w) el.scrollLeft += w;
		};
		const onScroll = () => {
			if (!raf)
				raf = requestAnimationFrame(() => {
					raf = 0;
					paint();
				});
			clearTimeout(settle);
			settle = setTimeout(normalize, 120);
		};
		el.addEventListener("scroll", onScroll, { passive: true });

		// It moves by itself only while on screen, the tab is visible and nobody is touching or
		// focusing it; never with «reduce motion».
		let paused = false;
		let visible = false;
		let resume: ReturnType<typeof setTimeout> | undefined;
		const pause = () => {
			paused = true;
			clearTimeout(resume);
		};
		const resumeSoon = () => {
			clearTimeout(resume);
			resume = setTimeout(() => {
				paused = false;
			}, 3500);
		};
		const seen = new IntersectionObserver(([entry]) => {
			visible = entry.isIntersecting;
		});
		seen.observe(el);
		const events: [string, () => void][] = [
			["pointerdown", pause],
			["mouseenter", pause],
			["focusin", pause],
			["mouseleave", resumeSoon],
			["touchend", resumeSoon],
			["pointerup", resumeSoon],
			["focusout", resumeSoon],
		];
		events.forEach(([name, fn]) => el.addEventListener(name, fn));
		const tick = setInterval(() => {
			if (reduced || paused || !visible || document.hidden) return;
			const card = el.querySelector<HTMLElement>("[data-card]");
			el.scrollBy({ left: (card?.offsetWidth ?? 200) + 16, behavior: "smooth" });
		}, 2600);
		const onResize = () => {
			normalize();
			paint();
		};
		window.addEventListener("resize", onResize);
		return () => {
			cancelAnimationFrame(start);
			if (raf) cancelAnimationFrame(raf);
			clearInterval(tick);
			clearTimeout(resume);
			clearTimeout(settle);
			seen.disconnect();
			el.removeEventListener("scroll", onScroll);
			events.forEach(([name, fn]) => el.removeEventListener(name, fn));
			window.removeEventListener("resize", onResize);
		};
	}, []);
	return (
		<div ref={ref} className="ld-swiper" dir="ltr" aria-label="بازی‌های بردینو">
			{LOOP.map(({ game, copy }) => {
				const real = copy === 1;
				return (
					<a
						key={`${game.id}-${copy}`}
						data-card
						dir="rtl"
						className="ld-card"
						href={`#${game.id}`}
						aria-hidden={real ? undefined : true}
						tabIndex={real ? undefined : -1}
						onClick={(e) => {
							e.preventDefault();
							openSection(game.id);
						}}
					>
						<span className="ld-phone">
							<span className="ld-notch" aria-hidden="true" />
							<img src={landingShot(style, game.shot)} alt="" width={405} height={720} loading="lazy" decoding="async" />
							<span className="ld-plate">
								<b>{game.name}</b>
								<small>{game.tag}</small>
							</span>
						</span>
					</a>
				);
			})}
		</div>
	);
}

/** Scrolls to a game's section, keeps its address in the bar (so it can be shared) and marks it a moment. */
function openSection(id: string) {
	const section = document.getElementById(id);
	if (!section) return;
	history.replaceState(null, "", `#${id}`);
	const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
	section.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "start" });
	section.classList.remove("ld-flash");
	void section.offsetWidth;
	section.classList.add("ld-flash");
	section.focus({ preventScroll: true });
}

/** A signed-in visitor sees the game's price as the server charges it (as on the گیمنت card). */
function LivePrice({ game }: { game: LandingGame }) {
	const { data } = useGamePrices();
	const entry = GAMES.find((g) => g.id === game.game);
	const lines = entry ? priceLines(entry, entry.price ? data?.result?.games?.[entry.price] : undefined) : null;
	return <>{lines ? `${lines.cost} · ${lines.pays}` : game.cost}</>;
}

function GameSection({ game, index, isLoggedIn }: { game: LandingGame; index: number; isLoggedIn: boolean }) {
	const style = useBdStyle();
	const play = isLoggedIn ? game.href : R.login;
	return (
		<section className="ld-game bd-step" id={game.id} tabIndex={-1} aria-labelledby={`${game.id}-title`}>
			<img className="ld-game-shot" src={landingShot(style, game.shot)} alt="" width={405} height={720} loading="lazy" decoding="async" />
			<div className="ld-game-body">
				<span className="ld-game-num">{fa(index + 1)}</span>
				<h3 id={`${game.id}-title`}>{game.name}</h3>
				<p className="ld-game-intro">{game.intro}</p>
				<dl className="ld-game-facts">
					<div>
						<dt>بازیکن</dt>
						<dd>{game.players}</dd>
					</div>
					<div>
						<dt>هزینه</dt>
						<dd>{isLoggedIn && game.game ? <LivePrice game={game} /> : game.cost}</dd>
					</div>
				</dl>
				<ol className="ld-game-steps">
					{game.steps.map((step) => (
						<li key={step}>{step}</li>
					))}
				</ol>
				<Link className="bd-action" href={play} onClick={() => !isLoggedIn && rememberDestination(game.href)}>
					{game.id === "gamemaster" ? "ساخت بازی" : "بازی کن"} <Icon name="arrow-right" />
				</Link>
			</div>
		</section>
	);
}

export default function GameShowcase({ isLoggedIn }: { isLoggedIn: boolean }) {
	// A shared link (lottery.bordino.co/#dowr) opens on its game once the page is drawn.
	useEffect(() => {
		const id = decodeURIComponent(window.location.hash.slice(1));
		if (LANDING_GAMES.some((g) => g.id === id)) requestAnimationFrame(() => openSection(id));
	}, []);
	return (
		<section className="bd-how ld-games" id="games" aria-labelledby="games-title">
			<div className="bd-section-head ld-games-head">
				<h2 id="games-title">
					بازی‌های بردینو
					<br />
					<span className="bd-em">روی هر کدام بزن.</span>
				</h2>
				<p>از بازی‌های گروهی با یک گوشی تا فال و معمای شهری؛ هر کارت را بزنی، توضیح کاملش را می‌بینی.</p>
			</div>
			<GameSwiper />
			<div className="ld-game-list">
				{LANDING_GAMES.map((game, i) => (
					<GameSection key={game.id} game={game} index={i} isLoggedIn={isLoggedIn} />
				))}
			</div>
		</section>
	);
}
