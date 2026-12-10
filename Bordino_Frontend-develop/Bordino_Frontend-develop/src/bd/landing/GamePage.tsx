"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";

import Link from "next/link";

import Icon from "../Icon";
import { rememberDestination } from "../afterLogin";
import { styleClass, useBdStyle } from "../appearance";
import { GAMES } from "../games";
import { priceLines, useGamePrices } from "../gamePrices";
import { Brand, R } from "../ui";
import { LANDING_GAMES, type LandingGame, landingShot } from "./games";
import { GAME_RULES } from "./rules";

import useAuthStore from "@/libs/stores/authStore";
import useThemeModeStore, { type BdStyle } from "@libs/uiHooks/useThemeModeStore";

/**
 * The public game pages (2026-12-10, owner): /games lists every game, /games/<id> introduces one —
 * what it is, its three looks side by side (picking one sets the app's look too), its full rules and
 * «بازی کن». Playing needs an account: a signed-out visitor gets a choice of signing up on the site
 * (then straight into the game) or installing the Android app. Drawn on the server for search engines
 * (Layout serverDrawn); hidden until the client draws it when another look is stored (landing.css).
 */

const LOOKS: [BdStyle, string, string][] = [
	["neu", "اسمورفی", "نرم؛ سایه‌های ملایم"],
	["brutal", "ماجراجویانه", "پوستر قرمز؛ خط‌های پررنگ"],
	["neon", "نئونی", "نبض بنفش و فیروزه‌ای"],
];

const APK_HREF = "/download/bordino.apk";

const noSubscribe = () => () => undefined;
/** False in the server's HTML and during hydration; true from the first client render after. */
function useClientReady() {
	return useSyncExternalStore(
		noSubscribe,
		() => true,
		() => false,
	);
}

/** Inside the Android app (it adds BordinoApp/<version> to its user agent) there is nothing to install. */
function useInApp() {
	return useSyncExternalStore(
		noSubscribe,
		() => /BordinoApp\//.test(navigator.userAgent),
		() => false,
	);
}

function SiteHeader({ isLoggedIn }: { isLoggedIn: boolean }) {
	return (
		<header className="bd-header">
			<Brand href="/" />
			<nav className="bd-header-links" aria-label="بخش‌های سایت">
				<Link href="/">صفحهٔ اصلی</Link>
				<Link href="/games">همهٔ بازی‌ها</Link>
				<Link href={R.rules}>راهنما</Link>
			</nav>
			<Link className="bd-action" href={isLoggedIn ? R.home : R.login}>
				{isLoggedIn ? "ورود به برنامه" : "ورود به بردینو"} <Icon name="arrow-up-right" />
			</Link>
		</header>
	);
}

/** Signed out: sign up on the site (the game is remembered for after the code) or get the Android app. */
function SignUpSheet({ game, onClose }: { game: LandingGame; onClose: () => void }) {
	const st = styleClass(useBdStyle());
	const inApp = useInApp();
	const first = useRef<HTMLAnchorElement>(null);
	useEffect(() => {
		first.current?.focus();
		const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [onClose]);
	return (
		<div className="bd-sheet-backdrop" role="presentation" onClick={(e) => e.target === e.currentTarget && onClose()}>
			<div className={`bd-product ${st} bd-sheet ld-signup`} role="dialog" aria-modal="true" aria-labelledby="ld-signup-title">
				<p className="ld-signup-title" id="ld-signup-title">
					برای بازی {game.name}، اول وارد بردینو شو
				</p>
				<p className="ld-signup-text">با شمارهٔ موبایل ثبت‌نام کن؛ بعد از کد پیامکی، مستقیم وارد همین بازی می‌شوی.</p>
				<Link ref={first} className="bd-sheet-item" href={R.login} onClick={() => rememberDestination(game.href)}>
					<Icon name="smartphone" /> ثبت‌نام در سایت
				</Link>
				{inApp ? null : (
					<a className="bd-sheet-item" href={APK_HREF} download="bordino.apk">
						<Icon name="download" /> دانلود اپ اندروید
					</a>
				)}
				<button type="button" className="bd-sheet-item bd-sheet-cancel" onClick={onClose}>
					بعداً
				</button>
			</div>
		</div>
	);
}

function PlayButton({ game, isLoggedIn }: { game: LandingGame; isLoggedIn: boolean }) {
	const [asking, setAsking] = useState(false);
	const label = game.id === "gamemaster" ? "ساخت بازی" : "بازی کن";
	if (isLoggedIn)
		return (
			<Link className="bd-action" href={game.href}>
				{label} <Icon name="arrow-right" />
			</Link>
		);
	return (
		<>
			<button type="button" className="bd-action" onClick={() => setAsking(true)} aria-haspopup="dialog">
				{label} <Icon name="arrow-right" />
			</button>
			{asking ? <SignUpSheet game={game} onClose={() => setAsking(false)} /> : null}
		</>
	);
}

function LivePrice({ game }: { game: LandingGame }) {
	const { data } = useGamePrices();
	const entry = GAMES.find((g) => g.id === game.game);
	const lines = entry ? priceLines(entry, entry.price ? data?.result?.games?.[entry.price] : undefined) : null;
	return <>{lines ? `${lines.cost} · ${lines.pays}` : game.cost}</>;
}

/** The three looks side by side; the chosen one is marked, «همین را انتخاب کن» sets it (app too). */
function LookPicker({ game }: { game: LandingGame }) {
	const style = useBdStyle();
	const setStyle = useThemeModeStore((s) => s.setStyle);
	return (
		<section className="ld-looks" aria-labelledby="ld-looks-title">
			<h2 id="ld-looks-title">طرح دلخواهت را انتخاب کن</h2>
			<p className="ld-sub">{game.name} در هر سه طرح بردینو. طرحی که انتخاب کنی، در کل برنامه هم همان می‌شود.</p>
			<div className="ld-look-row">
				{LOOKS.map(([value, name, note]) => {
					const chosen = value === style;
					return (
						<figure key={value} className={`ld-look${chosen ? " is-chosen" : ""}`}>
							<span className="ld-phone ld-look-phone">
								<span className="ld-notch" aria-hidden="true" />
								<img src={landingShot(value, game.shot)} alt={`${game.name} در طرح ${name}`} width={405} height={720} loading="lazy" decoding="async" />
							</span>
							<figcaption>
								<b>{name}</b>
								<small>{note}</small>
							</figcaption>
							<button type="button" className={chosen ? "bd-secondary" : "bd-action"} aria-pressed={chosen} onClick={() => setStyle(value)}>
								{chosen ? (
									<>
										<Icon name="check" /> طرح فعلی
									</>
								) : (
									"همین را انتخاب کن"
								)}
							</button>
						</figure>
					);
				})}
			</div>
		</section>
	);
}

function Footer() {
	return (
		<footer className="bd-landing-footer">
			<span>بردینو · بازی، سکه، قرعه‌کشی</span>
			<span>
				<Link href="/games">همهٔ بازی‌ها</Link> · <Link href={R.rules}>قوانین</Link> · <Link href={R.privacy}>حریم خصوصی</Link>
			</span>
		</footer>
	);
}

export function GamePage({ id }: { id: string }) {
	const style = useBdStyle();
	const ready = useClientReady();
	const { isLoggedIn } = useAuthStore();
	const game = LANDING_GAMES.find((g) => g.id === id);
	if (!game) return null;
	const rules = GAME_RULES[game.id] ?? [];
	const others = LANDING_GAMES.filter((g) => g.id !== game.id);
	return (
		<article className={`bd-product bd-landing ${styleClass(style)} lay-1 bd-page ld-page`} aria-label={game.name} data-bd-ready={ready ? "" : undefined}>
			<SiteHeader isLoggedIn={isLoggedIn} />
			<main id="main">
				<nav className="ld-crumbs" aria-label="مسیر صفحه">
					<Link href="/">بردینو</Link>
					<span aria-hidden="true">/</span>
					<Link href="/games">بازی‌ها</Link>
					<span aria-hidden="true">/</span>
					<span aria-current="page">{game.name}</span>
				</nav>
				<section className="ld-game-hero">
					<div className="ld-game-hero-copy">
						<p className="bd-overline">
							<Icon name="sparkles" /> {game.tag}
						</p>
						<h1>{game.name}</h1>
						<p className="ld-game-lead">{game.intro}</p>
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
						<div className="bd-actions">
							<PlayButton game={game} isLoggedIn={isLoggedIn} />
							<a className="bd-secondary" href="#rules">
								قوانین بازی
							</a>
						</div>
						{isLoggedIn ? null : (
							<p className="bd-login-note">
								<Icon name="smartphone" /> برای بازی باید در سایت یا اپ بردینو ثبت‌نام کنی.
							</p>
						)}
					</div>
					<span className="ld-phone ld-hero-phone">
						<span className="ld-notch" aria-hidden="true" />
						<img src={landingShot(style, game.shot)} alt={`صفحهٔ بازی ${game.name}`} width={405} height={720} decoding="async" fetchPriority="high" />
					</span>
				</section>
				<section className="ld-quick" aria-labelledby="ld-quick-title">
					<h2 id="ld-quick-title">به زبان ساده</h2>
					<ol className="ld-game-steps">
						{game.steps.map((step) => (
							<li key={step}>{step}</li>
						))}
					</ol>
				</section>
				<LookPicker game={game} />
				<section className="ld-rules" id="rules" aria-labelledby="ld-rules-title">
					<h2 id="ld-rules-title">قوانین کامل {game.name}</h2>
					<div className="ld-rule-list">
						{rules.map((block) => (
							<div key={block.title} className="bd-step ld-rule">
								<h3>{block.title}</h3>
								{block.paragraphs.map((p) => (
									<p key={p}>{p}</p>
								))}
							</div>
						))}
					</div>
					<div className="bd-actions">
						<PlayButton game={game} isLoggedIn={isLoggedIn} />
					</div>
				</section>
				<section className="ld-others" aria-labelledby="ld-others-title">
					<h2 id="ld-others-title">بازی‌های دیگر</h2>
					<div className="ld-chip-row">
						{others.map((g) => (
							<Link key={g.id} className="ld-chip" href={`/games/${g.id}`}>
								{g.name}
							</Link>
						))}
					</div>
				</section>
			</main>
			<Footer />
		</article>
	);
}

export function GamesIndex() {
	const style = useBdStyle();
	const ready = useClientReady();
	const { isLoggedIn } = useAuthStore();
	return (
		<article className={`bd-product bd-landing ${styleClass(style)} lay-1 bd-page ld-page`} aria-label="بازی‌های بردینو" data-bd-ready={ready ? "" : undefined}>
			<SiteHeader isLoggedIn={isLoggedIn} />
			<main id="main">
				<nav className="ld-crumbs" aria-label="مسیر صفحه">
					<Link href="/">بردینو</Link>
					<span aria-hidden="true">/</span>
					<span aria-current="page">بازی‌ها</span>
				</nav>
				<section className="ld-index-head">
					<h1>بازی‌های بردینو</h1>
					<p className="ld-game-lead">از بازی‌های گروهی با یک گوشی تا حکم، فال و معمای شهری. هر بازی را باز کن تا قوانین و طرح‌هایش را ببینی.</p>
				</section>
				<GameCards />
			</main>
			<Footer />
		</article>
	);
}

/** The short list of games (landing page and /games): picture, name, line, a link to its page. */
export function GameCards() {
	const style = useBdStyle();
	return (
		<ul className="ld-cards">
			{LANDING_GAMES.map((g) => (
				<li key={g.id}>
					<Link className="ld-mini bd-step" href={`/games/${g.id}`}>
						<img src={landingShot(style, g.shot)} alt="" width={405} height={720} loading="lazy" decoding="async" />
						<span>
							<b>{g.name}</b>
							<small>{g.tag}</small>
							<em>{g.intro}</em>
							<span className="ld-more">
								قوانین و جزئیات <Icon name="arrow-right" />
							</span>
						</span>
					</Link>
				</li>
			))}
		</ul>
	);
}
