"use client";

import { useEffect, useRef, useState } from "react";

import Link from "next/link";
import { useRouter } from "next/navigation";

import Icon, { type IconName } from "../Icon";
import { fa } from "../format";
import { Chips, EmptyState, LoadState, Notice, Panel } from "../ui";
import CreatorShell, { GM, usePlayerSwitch } from "./CreatorShell";
import StepBar from "./builder/StepBar";
import TemplatePicker from "./builder/TemplatePicker";
import {
	CATEGORY_LABEL,
	type Category,
	type GameStatus,
	type GameSummary,
	STATUS_LABEL,
	createGame,
	saveProfile,
	useDashboard,
	useGmProfile,
	useMyGames,
	useTemplates,
} from "./api";
import { useQueryClient } from "@tanstack/react-query";

import { gameErrorMessage } from "@/api/games/request";

function dateText(iso: string | null) {
	return iso ? new Intl.DateTimeFormat("fa-IR", { month: "long", day: "numeric", hour: "2-digit", minute: "2-digit" }).format(new Date(iso)) : "—";
}

/** What the creator should do next with a game, in a few words. */
function nextStep(g: GameSummary): string {
	const v = g.latest_version;
	if (g.status === "draft") return "پیش‌نویس؛ بعد از کامل شدن برای بررسی بفرست.";
	if (g.status === "submitted" || v?.status === "submitted")
		return v?.auto_approve_at && new Date(v.auto_approve_at).getTime() > Date.now() ? `بردینو در حال بررسی است؛ اگر نکته‌ای نباشد تا ${dateText(v.auto_approve_at)} خودکار تأیید می‌شود.` : "بردینو در حال بررسی است.";
	if (g.status === "changes_requested") return "بردینو اصلاح خواسته؛ پیامش را ببین.";
	if (g.status === "rejected") return "رد شد؛ پیام بررسی را ببین.";
	if (g.status === "approved" || v?.status === "approved") return "تأیید شد؛ حالا منتشرش کن.";
	if (g.status === "paused") return g.paused_by_admin ? "بردینو متوقفش کرده است." : "متوقف است.";
	if (g.status === "scheduled") return "منتشر شده؛ از زمان شروع باز می‌شود.";
	if (g.status === "published") return "برای بازیکنان باز است.";
	if (g.status === "expired") return "به پایان رسیده؛ برای تمدید یا دورهٔ تازه، نسخهٔ تازه بفرست.";
	return "";
}

const BOARD_NAME: Record<string, string> = { progress: "بیشترین مرحله", score: "بیشترین سکه", speed: "سریع‌ترین پایان", participation: "فعالیت", team: "تیمی" };

/** A published game's life at a glance: days left / end date, players, the leaderboard. */
function lifeLine(g: GameSummary): string {
	if (!g.live_version) return g.leaderboard && g.leaderboard !== "none" ? `جدول: ${BOARD_NAME[g.leaderboard] ?? ""}` : "";
	const parts: string[] = [];
	if (g.status === "expired") parts.push(g.expires_at ? `پایان: ${dateText(g.expires_at)}` : "به پایان رسیده");
	else if (g.days_left != null) parts.push(g.days_left === 0 ? "امروز تمام می‌شود" : `${fa(g.days_left)} روز مانده (تا ${dateText(g.expires_at)})`);
	else parts.push("بدون پایان خودکار");
	parts.push(`${fa(g.active ?? 0)} فعال`, `${fa(g.finished ?? 0)} تمام کرده`);
	parts.push(g.leaderboard && g.leaderboard !== "none" ? `جدول: ${BOARD_NAME[g.leaderboard] ?? ""}${g.board_final ? " (نهایی)" : ""}` : "بدون جدول");
	if ((g.edition ?? 1) > 1) parts.push(`دورهٔ ${fa(g.edition)}`);
	return parts.join("، ");
}

export function GameRow({ g }: { g: GameSummary }) {
	return (
		<Link href={GM.game(g.id)} className="bd-mission mi-row gm-row" data-state={g.status}>
			<span className="bd-mission-icon">
				<Icon name={g.category === "business" ? "coffee" : g.category === "personal" ? "gift" : "map-pin"} />
			</span>
			<span className="bd-mission-copy">
				<b>{g.title || "بازی بی‌نام"}</b>
				<small>
					{CATEGORY_LABEL[g.category]} · {fa(g.stages)} مرحله · {nextStep(g)}
				</small>
				{lifeLine(g) ? <small className="gm-row-meta">{lifeLine(g)}</small> : null}
				<span className={`bd-tag mi-state gm-st-${g.status}`}>{STATUS_LABEL[g.status]}</span>
			</span>
			<Icon name="chevron-right" />
		</Link>
	);
}

export type Filter = "all" | "draft" | "review" | "live" | "archived";
const FILTERS: [Filter, string][] = [
	["all", "همه"],
	["draft", "پیش‌نویس"],
	["review", "بررسی"],
	["live", "منتشرشده"],
	["archived", "تمام‌شده"],
];
const IN: Record<Exclude<Filter, "all">, GameStatus[]> = {
	draft: ["draft", "changes_requested", "rejected"],
	review: ["submitted", "approved"],
	live: ["published", "scheduled", "paused"],
	archived: ["expired", "archived"],
};

const isFilter = (v: unknown): v is Filter => FILTERS.some(([k]) => k === v);
const listHref = (f: Filter) => (f === "all" ? GM.games : `${GM.games}?filter=${f}`);

/** What the creator must do about a game now, if anything: the exact action and where it is done. */
export function attentionOf(g: GameSummary): { text: string; cta: string; href: string } | null {
	if (g.status === "archived") return null;
	const v = g.latest_version;
	const at = (step: string) => (g.category === "personal" ? `${GM.game(g.id)}?step=${step}` : GM.game(g.id));
	if (g.paused_by_admin) return { text: "بردینو این بازی را متوقف کرده است.", cta: "دیدن جزئیات", href: at("share") };
	if (v?.status === "approved" && g.status !== "expired")
		return { text: "تأیید شد؛ هر وقت آماده بودی فعالش کن.", cta: "فعالش کن", href: at("share") };
	if (g.status === "changes_requested") return { text: "بردینو چند اصلاح خواسته است.", cta: "اصلاح‌ها را ببین", href: at("share") };
	if (g.status === "rejected") return { text: "بردینو این نسخه را رد کرد.", cta: "دلیلش را ببین", href: at("share") };
	if (["published", "scheduled", "paused"].includes(g.status) && g.days_left != null && g.days_left <= 7)
		return { text: g.days_left === 0 ? "امروز تمام می‌شود." : `${fa(g.days_left)} روز دیگر تمام می‌شود.`, cta: "تمدید کن", href: GM.game(g.id) };
	return null;
}

const START: [Category, string, string, IconName][] = [
	["personal", "شخصی", "هدیه یا معما برای یک نفر", "gift"],
	["business", "کسب‌وکار", "مشتری‌ها را به فروشگاهت بیاور", "coffee"],
	["pro", "حرفه‌ای", "گنج‌یابی شهری و مسابقه", "map-pin"],
];

/** Game Master home (2026-12-11): first a way to start a challenge, then the drafts to go on with, then
 * the games that need the creator — each with its exact next action; the numbers after. */
export function Dashboard() {
	const games = useMyGames();
	const dash = useDashboard();
	const list = games.data?.result?.games ?? [];
	const inTab = (f: Exclude<Filter, "all">) => list.filter((g) => IN[f].includes(g.status)).length;
	const drafts = list.filter((g) => g.status === "draft" && g.latest_version?.status !== "approved").slice(0, 3);
	const attention = list.flatMap((g) => {
		const a = attentionOf(g);
		return a ? [{ g, a }] : [];
	});
	return (
		<CreatorShell nav="home" title="گیم مستر">
			<section className="bd-feature-band gmb-hero" aria-labelledby="gmb-hero-title">
				<div>
					<h2 id="gmb-hero-title">یک چالش تازه بساز</h2>
					<p>یک هدیهٔ تعاملی یا معما برای یک نفر، یا چالشی برای مشتری‌ها و بازیکن‌ها.</p>
				</div>
				<div className="gmb-hero-actions">
					{START.map(([c, label, text, icon], i) => (
						<Link key={c} href={`${GM.create}?category=${c}`} className={i === 0 ? "bd-action gmb-start" : "bd-secondary gmb-start"}>
							<Icon name={icon} />
							<span>
								<b>{label}</b>
								<small>{text}</small>
							</span>
						</Link>
					))}
				</div>
			</section>
			<LoadState loading={games.isLoading} error={games.error} onRetry={games.refetch} />
			{drafts.length ? (
				<Panel title="ادامهٔ پیش‌نویس‌ها">
					<ul className="gmb-rows">
						{drafts.map((g) => (
							<li key={g.id} className="gmb-row">
								<span className="gmb-row-icon" aria-hidden="true">
									<Icon name="pencil" />
								</span>
								<span className="gmb-row-copy">
									<b>{g.title || "بازی بی‌نام"}</b>
									<small>
										{CATEGORY_LABEL[g.category]}، {fa(g.stages)} مرحله
										{g.draft_saved_at ? `، آخرین ذخیره ${dateText(g.draft_saved_at)}` : ""}
									</small>
								</span>
								<Link className="bd-secondary gmb-row-cta" href={g.category === "personal" ? `${GM.game(g.id)}?step=personalize` : GM.game(g.id)}>
									ادامه <span className="gmb-sr">«{g.title || "بازی بی‌نام"}»</span>
								</Link>
							</li>
						))}
					</ul>
				</Panel>
			) : null}
			{attention.length ? (
				<Panel title="منتظر توست">
					<ul className="gmb-rows">
						{attention.map(({ g, a }) => (
							<li key={g.id} className="gmb-row" data-attention>
								<span className="gmb-row-icon" aria-hidden="true">
									<Icon name="circle-alert" />
								</span>
								<span className="gmb-row-copy">
									<b>{g.title || "بازی بی‌نام"}</b>
									<small>{a.text}</small>
								</span>
								<Link className="bd-action gmb-row-cta" href={a.href}>
									{a.cta} <span className="gmb-sr">«{g.title || "بازی بی‌نام"}»</span>
								</Link>
							</li>
						))}
					</ul>
				</Panel>
			) : null}
			{games.data && !list.length ? (
				<EmptyState icon="sparkles" title="هنوز چالشی نساخته‌ای" text="از یک تجربهٔ آماده شروع کن؛ اول خودت امتحانش کن، بعد برای دوستت شخصی‌اش کن." />
			) : null}
			<Panel title="شروع سریع با یک تجربهٔ آماده">
				<TemplatePicker compact />
			</Panel>
			<div className="gm-stats">
				{(
					[
						["همهٔ بازی‌ها", list.length, "list", "all"],
						["پیش‌نویس", inTab("draft"), "pencil", "draft"],
						["در بررسی", inTab("review"), "hourglass", "review"],
						["منتشرشده", inTab("live"), "badge-check", "live"],
						["تمام‌شده", inTab("archived"), "inbox", "archived"],
						["بازیکنان", dash.data?.result?.players ?? 0, "users", "all"],
						["تمام کرده‌اند", dash.data?.result?.completed ?? 0, "trophy", "all"],
					] as [string, number, IconName, Filter][]
				).map(([label, n, icon, f]) => (
					<Link key={label} href={listHref(f)} className="bd-panel gm-stat" aria-label={`${label}: ${fa(n)} — باز کردن در «بازی‌های من»`}>
						<Icon name={icon} />
						<b>{fa(n)}</b>
						<small>{label}</small>
					</Link>
				))}
			</div>
			{list.length ? (
				<Panel title="آخرین بازی‌ها" headExtra={<Link href={GM.games} className="bd-text-btn">همه →</Link>}>
					<div className="bd-mission-list">
						{list.slice(0, 5).map((g) => (
							<GameRow key={g.id} g={g} />
						))}
					</div>
				</Panel>
			) : null}
		</CreatorShell>
	);
}

export function GamesList({ initial }: { initial?: string }) {
	const { data, isLoading, error, refetch } = useMyGames();
	const router = useRouter();
	const [filter, setFilterState] = useState<Filter>(isFilter(initial) ? initial : "all");
	// The tab is in the address too: a dashboard card opens it, and «back» from a game returns to it.
	const setFilter = (f: Filter) => {
		setFilterState(f);
		router.replace(listHref(f), { scroll: false });
	};
	const list = (data?.result?.games ?? []).filter((g) => filter === "all" || IN[filter].includes(g.status));
	return (
		<CreatorShell
			nav="games"
			title="بازی‌های من"
			actions={
				<Link href={GM.create} className="bd-action">
					<Icon name="plus" /> ساخت بازی
				</Link>
			}
		>
			<Chips label="وضعیت بازی‌ها" value={filter} onChange={setFilter} options={FILTERS} />
			<LoadState loading={isLoading} error={error} onRetry={refetch} />
			{data && !list.length ? <EmptyState title="بازی‌ای اینجا نیست" text="بازی‌های این وضعیت اینجا نشان داده می‌شوند." /> : null}
			{list.length ? (
				<div className="bd-panel bd-missions mi-list">
					<div className="bd-mission-list">
						{list.map((g) => (
							<GameRow key={g.id} g={g} />
						))}
					</div>
				</div>
			) : null}
		</CreatorShell>
	);
}


const CATEGORIES: [Category, string, string, IconName][] = [
	["personal", "شخصی", "هدیه یا معما برای تولد، سالگرد یا یک دوست؛ فقط با لینک خصوصی.", "gift"],
	["business", "کسب‌وکار", "مشتری را با معما و QR به فروشگاهت بیاور.", "coffee"],
	["pro", "حرفه‌ای", "گنج‌یابی شهری، تور و مسابقه.", "map-pin"],
];
const isCategory = (v: unknown): v is Category => v === "personal" || v === "business" || v === "pro";

/** «ساخت چالش» (2026-12-11): the kind first; a personal one goes on to step 1 of its four steps (an
 * experience to start from), the others to their templates as before. Nothing is created by opening it. */
export function NewGame() {
	const templates = useTemplates();
	const profile = useGmProfile();
	const [category, setCategory] = useState<Category | null>(null);
	const [suggested, setSuggested] = useState<string | null>(null);
	useEffect(() => {
		if (category) return;
		const q = new URLSearchParams(window.location.search);
		const fromUrl = q.get("category");
		const id = q.get("template");
		if (isCategory(fromUrl)) {
			setCategory(fromUrl);
			return;
		}
		if (id) {
			if (!templates.data) return; // (its kind comes with the templates)
			const t = templates.data.result?.templates?.find((x) => x.id === id);
			if (t) {
				setSuggested(t.id);
				setCategory(t.category);
				return;
			}
		}
		if (!profile.data) return;
		const intent = profile.data.result?.profile.intent;
		setCategory(isCategory(intent) ? intent : "personal");
	}, [category, templates.data, profile.data]);
	const choose = (c: Category) => {
		setCategory(c);
		window.history.replaceState(window.history.state, "", `${GM.create}?category=${c}`);
	};
	return (
		<CreatorShell nav="create" title="ساخت چالش">
			{category === "personal" ? <StepBar current="choose" reachable={[]} /> : null}
			<Panel title="چه چالشی می‌سازی؟">
				<div className="gm-choice-grid gmb-kinds" role="radiogroup" aria-label="نوع چالش">
					{CATEGORIES.map(([value, label, text, icon]) => (
						<button key={value} type="button" role="radio" aria-checked={category === value} className="gm-choice" onClick={() => choose(value)}>
							<Icon name={icon} />
							<b>{label}</b>
							<small>{text}</small>
						</button>
					))}
				</div>
			</Panel>
			{category === "personal" ? (
				<Panel title="۱. یک تجربه انتخاب کن">
					<p className="bd-muted gmb-lead">
						«اول خودت بازی کن» چیزی نمی‌سازد. «شخصی‌سازی این قالب» یک پیش‌نویس جدا برای تو می‌سازد که بعد متن‌ها، سؤال‌ها و پیام پایانش را عوض می‌کنی.
					</p>
					<TemplatePicker suggested={suggested} />
				</Panel>
			) : category ? (
				<OtherTemplates category={category} suggested={suggested} />
			) : (
				<LoadState loading error={null} />
			)}
		</CreatorShell>
	);
}

/** A business or pro game's templates (as before 2026-12-11): one tap makes it, or start empty. */
function OtherTemplates({ category, suggested }: { category: Category; suggested: string | null }) {
	const router = useRouter();
	const templates = useTemplates();
	const [busy, setBusy] = useState<string | null>(null);
	const [problem, setProblem] = useState<string | null>(null);
	const suggestedRef = useRef<HTMLButtonElement | null>(null);
	useEffect(() => {
		if (suggested) suggestedRef.current?.scrollIntoView({ block: "center" });
	}, [suggested]);
	const create = async (template: string | null) => {
		if (busy) return;
		setBusy(template ?? "empty");
		setProblem(null);
		try {
			const { game } = await createGame(category, template);
			router.replace(GM.game(game.id));
		} catch (e) {
			setProblem(gameErrorMessage(e));
			setBusy(null);
		}
	};
	const shown = (templates.data?.result?.templates ?? [])
		.filter((t) => t.category === category || (category === "pro" && t.category !== "personal"))
		.sort((a, b) => Number(b.id === suggested) - Number(a.id === suggested));
	return (
		<Panel title="از یک قالب شروع کن">
			<LoadState loading={templates.isLoading} error={templates.error} onRetry={templates.refetch} />
			<div className="gm-choice-grid">
				{shown.map((t) => (
					<button
						key={t.id}
						ref={t.id === suggested ? suggestedRef : undefined}
						type="button"
						className={`gm-choice gm-template${t.id === suggested ? " gm-template-suggested" : ""}`}
						disabled={!!busy}
						aria-busy={busy === t.id}
						onClick={() => void create(t.id)}
					>
						<Icon name={(t.icon as IconName) ?? "sparkles"} />
						{t.id === suggested ? <span className="bd-tag">آمادهٔ ساخت</span> : null}
						<b>{t.name}</b>
						<small>
							{t.summary} ({fa(t.stages)} مرحله)
						</small>
						{busy === t.id ? <Icon name="loader-circle" className="bd-spin" /> : null}
					</button>
				))}
				<button type="button" className="gm-choice gm-template" disabled={!!busy} onClick={() => void create(null)}>
					<Icon name="plus" />
					<b>بازی خالی</b>
					<small>از صفر؛ مرحله‌ها را خودت بساز.</small>
				</button>
			</div>
			{problem ? <Notice>{problem}</Notice> : null}
		</Panel>
	);
}

/** The creator's details and the way back to Player Mode. */
export function CreatorSettings() {
	const { data } = useGmProfile();
	const queryClient = useQueryClient();
	const toPlayer = usePlayerSwitch();
	const p = data?.result?.profile;
	const [name, setName] = useState<string | null>(null);
	const [phone, setPhone] = useState<string | null>(null);
	const [saved, setSaved] = useState<string | null>(null);
	const save = async () => {
		try {
			await saveProfile({ business_name: name ?? p?.business_name ?? "", business_phone: phone ?? p?.business_phone ?? "" });
			setSaved("ذخیره شد.");
			void queryClient.invalidateQueries();
		} catch (e) {
			setSaved(gameErrorMessage(e));
		}
	};
	return (
		<CreatorShell nav="settings" title="تنظیمات سازنده">
			<Panel title="مشخصات سازنده">
				<label className="rt-field">
					<span>نام کسب‌وکار یا سازنده</span>
					<input value={name ?? p?.business_name ?? ""} maxLength={120} onChange={(e) => setName(e.target.value)} />
				</label>
				<label className="rt-field">
					<span>تلفن کسب‌وکار</span>
					<input value={phone ?? p?.business_phone ?? ""} maxLength={20} dir="ltr" inputMode="tel" onChange={(e) => setPhone(e.target.value)} />
				</label>
				<small className="bd-muted">نام سازنده در بازی‌های منتشرشدهٔ بعدی به بازیکنان نشان داده می‌شود.</small>
				<div className="bd-actions">
					<button type="button" className="bd-action" onClick={() => void save()}>
						ذخیره
					</button>
				</div>
				{saved ? <Notice tone="info">{saved}</Notice> : null}
			</Panel>
			<Panel title="حالت برنامه">
				<p className="bd-muted">در حالت بازیکن، بازی‌ها را بازی می‌کنی؛ حسابت همان است و از حساب خارج نمی‌شوی.</p>
				<button type="button" className="bd-secondary" onClick={() => void toPlayer()}>
					<Icon name="gamepad-2" /> رفتن به حالت بازیکن
				</button>
			</Panel>
			<Panel title="قوانین">
				<p className="bd-muted">قوانین گیم مستر را {p?.onboarded ? "پذیرفته‌ای" : "هنوز نپذیرفته‌ای"}. هر بازی عمومی قبل از انتشار توسط بردینو بررسی می‌شود.</p>
			</Panel>
		</CreatorShell>
	);
}

export { dateText };
