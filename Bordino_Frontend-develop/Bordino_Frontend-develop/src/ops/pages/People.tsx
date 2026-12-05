"use client";

import { type FormEvent, useState } from "react";

import Link from "next/link";

import Icon from "@/bd/Icon";
import { fa } from "@/bd/format";
import { EmptyState, LoadState, Panel } from "@/bd/ui";

import DayBars from "../DayBars";
import OpsShell, { OPS } from "../Shell";
import { ago, dateText, useOps } from "../client";
import { UserDetail, type UserCard } from "./Admin";
import { Tile } from "./Home";

const toman = (n: number) => `${fa(n)} تومان`;

// ── «پرداخت‌ها» ──

interface Period {
	paid: number;
	toman: number;
	payers: number;
	unfinished: number;
	unfinished_toman: number;
	failed: number;
}
interface Payment {
	kind: "coins" | "game_master";
	id: string;
	user_id: string;
	phone: string;
	name: string;
	what: string;
	coins: number | null;
	amount_toman: number;
	status: string;
	status_label: string;
	mode: string;
	ref_number: string;
	time: string;
	paid_at: string | null;
}
interface Summary {
	total: Record<"today" | "days_7" | "days_30" | "all", Period>;
	payers_ever: number;
	days: string[];
	toman_per_day: number[];
	packages: { coins: number; paid: number; toman: number }[];
	top_payers: { user_id: string; phone: string; name: string; paid: number; toman: number }[];
	test_payments: number;
}

const PERIOD: [keyof Summary["total"], string][] = [
	["today", "امروز"],
	["days_7", "۷ روز"],
	["days_30", "۳۰ روز"],
	["all", "همه"],
];

/** Who paid, how much, when: only live payments are income; unfinished ones are listed apart. */
export function PaymentsPage() {
	const q = useOps<{ summary: Summary; payments: Payment[] }>("payments/", 60_000);
	const [period, setPeriod] = useState<keyof Summary["total"]>("days_30");
	const s = q.data?.summary;
	const t = s?.total[period];
	return (
		<OpsShell nav="payments" title="پرداخت‌ها">
			<p className="bd-muted">فقط پرداخت‌های واقعی درگاه زیبال حساب می‌شوند. «نیمه‌کاره» یعنی صفحهٔ پرداخت باز شد ولی پولی پرداخت نشد.</p>
			<LoadState loading={q.isLoading} error={q.error} onRetry={q.refetch} />
			{s && t ? (
				<>
					<div className="ng-chips" role="group" aria-label="بازهٔ زمانی">
						{PERIOD.map(([k, label]) => (
							<button key={k} type="button" aria-pressed={period === k} className="ng-chip" onClick={() => setPeriod(k)}>
								{label}
							</button>
						))}
					</div>
					<div className="gm-stats">
						<Tile label="مبلغ پرداخت‌شده" value={toman(t.toman)} icon="wallet" />
						<Tile label="تعداد پرداخت" value={t.paid} icon="receipt" />
						<Tile label="پرداخت‌کننده" value={t.payers} icon="users" hint={`از ابتدا: ${fa(s.payers_ever)} نفر`} />
						<Tile label="میانگین هر پرداخت" value={t.paid ? toman(Math.round(t.toman / t.paid)) : "—"} icon="coins" />
						<Tile label="نیمه‌کاره" value={t.unfinished} icon="clock" hint={t.unfinished ? `${toman(t.unfinished_toman)} پرداخت نشد` : undefined} />
						<Tile label="ناموفق یا لغوشده" value={t.failed} icon="x" />
					</div>
					<Panel title="مبلغ پرداختی در روز (۳۰ روز)">
						<DayBars title="پرداخت روزانه" days={s.days} values={s.toman_per_day} unit="تومان" />
					</Panel>
					<div className="ops-charts">
						<Panel title="بسته‌های سکه">
							{s.packages.length ? (
								<ul className="ops-facts">
									{s.packages.map((p) => (
										<li key={p.coins}>
											بستهٔ {fa(p.coins)} سکه: {fa(p.paid)} بار، {toman(p.toman)}
										</li>
									))}
								</ul>
							) : (
								<p className="bd-muted">هنوز بسته‌ای فروخته نشده.</p>
							)}
						</Panel>
						<Panel title="بیشترین پرداخت">
							{s.top_payers.length ? (
								<ol className="ops-facts">
									{s.top_payers.map((p) => (
										<li key={p.user_id}>
											<Link href={OPS.user(p.user_id)}>{p.name || p.phone}</Link>: {toman(p.toman)} ({fa(p.paid)} بار)
										</li>
									))}
								</ol>
							) : (
								<p className="bd-muted">هنوز کسی پرداخت نکرده.</p>
							)}
						</Panel>
					</div>
					<Panel title="همهٔ پرداخت‌ها">
						<PaymentTable rows={q.data?.payments ?? []} withUser />
						{s.test_payments ? <small className="bd-muted">{fa(s.test_payments)} پرداخت آزمایشی (بدون جابه‌جایی پول) جزو جمع‌ها نیست.</small> : null}
					</Panel>
				</>
			) : null}
		</OpsShell>
	);
}

function PaymentTable({ rows, withUser = false }: { rows: Payment[]; withUser?: boolean }) {
	if (!rows.length) return <p className="bd-muted">پرداختی نیست.</p>;
	return (
		<div className="ops-wide">
			<table>
				<thead>
					<tr>
						<th scope="col">زمان</th>
						{withUser ? <th scope="col">کاربر</th> : null}
						<th scope="col">برای</th>
						<th scope="col">مبلغ</th>
						<th scope="col">وضعیت</th>
						<th scope="col">پیگیری</th>
					</tr>
				</thead>
				<tbody>
					{rows.map((p) => (
						<tr key={p.kind + p.id} data-status={p.status}>
							<th scope="row">{dateText(p.time)}</th>
							{withUser ? (
								<td>
									<Link href={OPS.user(p.user_id)}>{p.name || p.phone}</Link>
								</td>
							) : null}
							<td>{p.kind === "coins" ? `${fa(p.coins ?? 0)} سکه` : `سازنده · ${p.what}`}</td>
							<td>{toman(p.amount_toman)}</td>
							<td>
								{p.status_label}
								{p.mode !== "live" ? <small className="bd-muted"> (آزمایشی)</small> : null}
							</td>
							<td dir="ltr">{p.ref_number || "—"}</td>
						</tr>
					))}
				</tbody>
			</table>
		</div>
	);
}

// ── «کاربران»: every user, sortable ──

interface Row {
	id: string;
	phone: string;
	name: string;
	gender: string;
	joined: string;
	last_active: string | null;
	coins: number;
	paid_toman: number;
	payments: number;
	games: number;
	active: boolean;
}
const SORT: [string, string][] = [
	["joined", "تازه‌ترین عضو"],
	["active", "آخرین فعالیت"],
	["paid", "بیشترین پرداخت"],
	["coins", "بیشترین سکه"],
	["games", "بیشترین بازی"],
];

export function UsersListPage() {
	const [sort, setSort] = useState("joined");
	const [page, setPage] = useState(1);
	const [q, setQ] = useState("");
	const [search, setSearch] = useState("");
	const data = useOps<{ total: number; page: number; pages: number; users: Row[] }>(`users/list/?sort=${sort}&page=${page}&q=${encodeURIComponent(search)}`);
	const submit = (e: FormEvent) => {
		e.preventDefault();
		setPage(1);
		setSearch(q.trim());
	};
	const d = data.data;
	return (
		<OpsShell nav="users" title="کاربران">
			<form className="ops-search" onSubmit={submit}>
				<input aria-label="جست‌وجوی کاربر" placeholder="موبایل یا نام کاربری" value={q} onChange={(e) => setQ(e.target.value)} />
				<button type="submit" className="bd-action">
					<Icon name="search" /> جست‌وجو
				</button>
			</form>
			<div className="ng-chips" role="group" aria-label="ترتیب">
				{SORT.map(([k, label]) => (
					<button
						key={k}
						type="button"
						aria-pressed={sort === k}
						className="ng-chip"
						onClick={() => {
							setSort(k);
							setPage(1);
						}}
					>
						{label}
					</button>
				))}
			</div>
			<LoadState loading={data.isLoading} error={data.error} onRetry={data.refetch} />
			{d ? <p className="bd-muted">{search ? `${fa(d.total)} کاربر با «${search}»` : `همهٔ کاربران: ${fa(d.total)} نفر`}</p> : null}
			{d && !d.users.length ? <EmptyState icon="search" title="کاربری پیدا نشد" /> : null}
			{d?.users.length ? (
				<div className="ops-list">
					{d.users.map((u) => (
						<Link key={u.id} href={OPS.user(u.id)} className="bd-panel ops-row" data-inactive={!u.active}>
							<span className="ops-row-main">
								<b>{u.name || u.phone}</b>
								<small className="bd-muted">
									{u.phone} · عضو از {dateText(u.joined, false)} · آخرین فعالیت {ago(u.last_active)}
								</small>
								<small>
									{fa(u.coins)} سکه · {fa(u.games)} بازی · {u.payments ? `${fa(u.payments)} پرداخت، ${toman(u.paid_toman)}` : "بدون پرداخت"}
								</small>
							</span>
							<Icon name="chevron-left" />
						</Link>
					))}
				</div>
			) : null}
			{d && d.pages > 1 ? (
				<div className="ops-pager">
					<button type="button" className="bd-action" disabled={page <= 1} onClick={() => setPage(page - 1)}>
						قبلی
					</button>
					<span>
						صفحهٔ {fa(page)} از {fa(d.pages)}
					</span>
					<button type="button" className="bd-action" disabled={page >= d.pages} onClick={() => setPage(page + 1)}>
						بعدی
					</button>
				</div>
			) : null}
		</OpsShell>
	);
}

// ── one user, 360° ──

interface Bets {
	rounds: number;
	won: number;
	staked?: number;
	paid_out?: number;
	last: string | null;
}
interface User360 extends UserCard {
	profile?: {
		gender: string;
		birthdate: string | null;
		avatar: string;
		has_photo: boolean;
		registration_step: string;
		referral_code: string;
		invited_by: string | null;
		invited: number;
		best_streak: number;
		signup_reasons: string[];
		interests: string[];
	};
	money?: {
		paid_toman: number;
		payments: number;
		first_paid: string | null;
		last_paid: string | null;
		unfinished: number;
		list: Payment[];
		coins_spent_on_games: { game: string; times: number; coins: number }[];
		host_sessions: number;
	};
	play?: Record<"crash" | "chicken" | "sudoku" | "pantomime" | "dowr", Bets>;
	rewards?: { videos: number; video_coins: number; videos_unconfirmed: number; missions: Record<string, number>; tickets: number; tickets_won: number };
	creator?: { games: Record<string, number>; blocked: boolean } | null;
	devices?: { web_push: string[]; app: string[] };
}

const GAME: Record<string, string> = {
	crash: "انفجار",
	chicken: "مرغ فراری",
	sudoku: "سودوکو",
	pantomime: "پانتومیم",
	dowr: "دُور",
	spy: "جاسوس",
	hokm: "حکم",
	game_2048: "۲۰۴۸",
	game_2048_undo: "۲۰۴۸ · برگشت یک حرکت",
	dowr_host: "دُور · امکانات میزبان",
	pantomime_host: "پانتومیم · امکانات میزبان",
};
const GENDER: Record<string, string> = { male: "مرد", female: "زن", M: "مرد", F: "زن" };
const MISSION: Record<string, string> = { started: "شروع‌شده", pending: "در انتظار بررسی", completed: "انجام‌شده", rejected: "ردشده" };

export function User360Page({ id }: { id: string }) {
	const q = useOps<{ user: User360 }>(`users/${id}/`);
	const u = q.data?.user;
	return (
		<OpsShell nav="users" title={u ? u.name || u.phone : "کاربر"}>
			<p>
				<Link href={OPS.users}>← همهٔ کاربران</Link>
			</p>
			<LoadState loading={q.isLoading} error={q.error} onRetry={q.refetch} />
			{u ? (
				<>
					<div className="gm-stats">
						<Tile label="پرداخت کرده" value={toman(u.money?.paid_toman ?? 0)} icon="wallet" hint={`${fa(u.money?.payments ?? 0)} پرداخت`} />
						<Tile label="سکه" value={u.points ?? 0} icon="coins" />
						<Tile label="موجودی نقدی" value={toman(u.cash ?? 0)} icon="banknote" />
						<Tile label="بازی‌ها" value={Object.values(u.play ?? {}).reduce((a, g) => a + g.rounds, 0)} icon="gamepad-2" />
						<Tile label="ویدیوی جایزه‌دار" value={u.rewards?.videos ?? 0} icon="play" hint={`${fa(u.rewards?.video_coins ?? 0)} سکه`} />
						<Tile label="دعوت کرده" value={u.profile?.invited ?? 0} icon="user-plus" />
					</div>
					{u.profile ? (
						<Panel title="مشخصات">
							<ul className="ops-facts">
								<li>جنسیت: {GENDER[u.profile.gender] ?? (u.profile.gender || "—")}</li>
								<li>تاریخ تولد: {u.profile.birthdate ? dateText(u.profile.birthdate, false) : "—"}</li>
								<li>عکس پروفایل: {u.profile.has_photo ? "عکس خودش" : u.profile.avatar ? "آواتار" : "—"}</li>
								<li>مرحلهٔ ثبت‌نام: {u.profile.registration_step || "—"}</li>
								<li>
									کد معرف: <code dir="ltr">{u.profile.referral_code || "—"}</code>
									{u.profile.invited_by ? ` · دعوت‌شده توسط ${u.profile.invited_by}` : ""}
								</li>
								<li>بهترین روزهای پیاپی: {fa(u.profile.best_streak ?? 0)}</li>
								{u.profile.interests.length ? <li>علاقه‌ها: {u.profile.interests.join("، ")}</li> : null}
								{u.profile.signup_reasons.length ? <li>دلیل ثبت‌نام: {u.profile.signup_reasons.join("، ")}</li> : null}
							</ul>
						</Panel>
					) : null}
					{u.money ? (
						<Panel title="پرداخت‌ها و خرج سکه">
							<ul className="ops-facts">
								<li>
									اولین پرداخت: {dateText(u.money.first_paid)} · آخرین: {dateText(u.money.last_paid)}
								</li>
								{u.money.unfinished ? <li>{fa(u.money.unfinished)} پرداخت نیمه‌کاره (پولی پرداخت نشد)</li> : null}
								{u.money.coins_spent_on_games.map((g) => (
									<li key={g.game}>
										{GAME[g.game] ?? g.game}: {fa(g.times)} بار، {fa(g.coins)} سکه
									</li>
								))}
								{u.money.host_sessions ? <li>امکانات میزبان: {fa(u.money.host_sessions)} بار</li> : null}
							</ul>
							<PaymentTable rows={u.money.list} />
						</Panel>
					) : null}
					{u.play ? (
						<Panel title="بازی‌ها">
							<div className="ops-wide">
								<table>
									<thead>
										<tr>
											<th scope="col">بازی</th>
											<th scope="col">دست / دور</th>
											<th scope="col">برد</th>
											<th scope="col">شرط (سکه)</th>
											<th scope="col">برداشت (سکه)</th>
											<th scope="col">آخرین بار</th>
										</tr>
									</thead>
									<tbody>
										{Object.entries(u.play).map(([k, g]) => (
											<tr key={k}>
												<th scope="row">{GAME[k] ?? k}</th>
												<td>{fa(g.rounds)}</td>
												<td>{k === "pantomime" || k === "dowr" ? "—" : fa(g.won)}</td>
												<td>{g.staked != null ? fa(g.staked) : "—"}</td>
												<td>{g.paid_out != null ? fa(g.paid_out) : "—"}</td>
												<td>{ago(g.last)}</td>
											</tr>
										))}
									</tbody>
								</table>
							</div>
						</Panel>
					) : null}
					{u.rewards ? (
						<Panel title="جایزه‌ها، مأموریت‌ها و قرعه‌کشی">
							<ul className="ops-facts">
								<li>
									ویدیوهای جایزه‌دار: {fa(u.rewards.videos)} ({fa(u.rewards.video_coins)} سکه){u.rewards.videos_unconfirmed ? ` · ${fa(u.rewards.videos_unconfirmed)} بدون تأیید` : ""}
								</li>
								<li>
									مأموریت‌ها:{" "}
									{Object.keys(u.rewards.missions).length
										? Object.entries(u.rewards.missions)
												.map(([s, n]) => `${MISSION[s] ?? s} ${fa(n)}`)
												.join("، ")
										: "—"}
								</li>
								<li>
									بلیت قرعه‌کشی: {fa(u.rewards.tickets)}
									{u.rewards.tickets_won ? ` · برنده: ${fa(u.rewards.tickets_won)}` : ""}
								</li>
							</ul>
						</Panel>
					) : null}
					{u.creator ? (
						<Panel title="سازندهٔ بازی (گیم مستر)">
							<ul className="ops-facts">
								{Object.entries(u.creator.games).map(([s, n]) => (
									<li key={s}>
										{s}: {fa(n)}
									</li>
								))}
								{u.creator.blocked ? <li>مسدود شده</li> : null}
							</ul>
						</Panel>
					) : null}
					{u.devices ? (
						<Panel title="دستگاه‌ها و اعلان‌ها">
							<ul className="ops-facts">
								<li>اپ اندروید: {u.devices.app.length ? u.devices.app.join("، ") : "—"}</li>
								<li>اعلان مرورگر: {u.devices.web_push.length ? `${fa(u.devices.web_push.length)} مرورگر` : "—"}</li>
								{u.devices.web_push.map((ua) => (
									<li key={ua}>
										<small className="bd-muted" dir="ltr">
											{ua}
										</small>
									</li>
								))}
							</ul>
						</Panel>
					) : null}
					<UserDetail u={u} />
				</>
			) : null}
		</OpsShell>
	);
}
