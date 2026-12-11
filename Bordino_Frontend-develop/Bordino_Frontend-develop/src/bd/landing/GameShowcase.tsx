"use client";

import { useEffect, useRef, useState } from "react";

import Link from "next/link";
import { useRouter } from "next/navigation";

import { useBdStyle } from "../appearance";
import { LANDING_GAMES, landingShot } from "./games";
import Shot from "./Shot";

/**
 * The games carousel (the café menu site's template swiper, caffemenu apps/web ThemeSwiper, 2026-12-10):
 * it moves one card at a time by itself, loops forever, can be swiped, and the card nearest the middle
 * is the biggest. Cards are rendered three times; when the scroll leaves the middle copy it jumps back by
 * one copy (the copies are identical, so the jump is invisible). Only the middle copy is reachable by
 * keyboard and screen readers. Each card opens its game's own page (/games/<id>, 2026-12-10).
 *
 * Pictures (2026-12-11, image-loading review): a lazy picture in a sideways row only starts loading when
 * its card is about to slide in, so every card the carousel brought in was an empty dark phone for a
 * moment. Now, once the row is near the screen, the look's 12 pictures (16–33 KB each; the three
 * copies share them) are fetched at once, and each frame shows a placeholder in the look's colour until
 * its picture is in. The name sits under the phone, not on a black plate over the picture.
 */
const LOOP = [0, 1, 2].flatMap((copy) => LANDING_GAMES.map((game) => ({ game, copy })));

function GameSwiper() {
	const style = useBdStyle();
	const ref = useRef<HTMLDivElement>(null);
	// Near the screen (or right away without IntersectionObserver): fetch every card's picture now.
	const [warm, setWarm] = useState(false);
	useEffect(() => {
		const el = ref.current;
		if (!el || warm) return undefined;
		if (typeof IntersectionObserver === "undefined") {
			setWarm(true);
			return undefined;
		}
		const near = new IntersectionObserver(
			([entry]) => {
				if (entry.isIntersecting) setWarm(true);
			},
			{ rootMargin: "900px 0px" },
		);
		near.observe(el);
		return () => near.disconnect();
	}, [warm]);
	useEffect(() => {
		if (!warm) return;
		for (const g of LANDING_GAMES) new Image().src = landingShot(style, g.shot);
	}, [warm, style]);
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
					<Link
						key={`${game.id}-${copy}`}
						data-card
						dir="rtl"
						className="ld-card"
						href={`/games/${game.id}`}
						aria-hidden={real ? undefined : true}
						tabIndex={real ? undefined : -1}
					>
						<span className="ld-phone">
							<span className="ld-notch" aria-hidden="true" />
							<Shot look={style} shot={game.shot} eager={warm} />
						</span>
						<span className="ld-cap">
							<b>{game.name}</b>
							<small>{game.tag}</small>
						</span>
					</Link>
				);
			})}
		</div>
	);
}

export default function GameShowcase() {
	// Links shared before the game pages (lottery.bordino.co/#dowr) open the game's page.
	const router = useRouter();
	useEffect(() => {
		const id = decodeURIComponent(window.location.hash.slice(1));
		if (LANDING_GAMES.some((g) => g.id === id)) router.replace(`/games/${id}`);
	}, [router]);
	return (
		<section className="bd-how ld-games" id="games" aria-labelledby="games-title">
			<div className="bd-section-head ld-games-head">
				<h2 id="games-title">
					بازی‌های بردینو
					<br />
					<span className="bd-em">روی هر کدام بزن.</span>
				</h2>
				<p>از بازی‌های گروهی با یک گوشی تا فال و معمای شهری؛ روی هر بازی بزن تا صفحه‌اش با قوانین و طرح‌هایش باز شود.</p>
			</div>
			<GameSwiper />
		</section>
	);
}
