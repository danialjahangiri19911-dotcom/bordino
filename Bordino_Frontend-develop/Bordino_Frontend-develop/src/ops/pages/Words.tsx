"use client";

import { useState } from "react";

import Icon from "@/bd/Icon";
import { fa } from "@/bd/format";
import { EmptyState, LoadState, Notice, Panel } from "@/bd/ui";

import OpsShell from "../Shell";
import { errorText, ops, useOps, useRefresh } from "../client";

/**
 * «کلمه‌های پانتومیم و دُور» (2026-12-06, the owner): each game's settings, topics and cards — edit, move
 * to another topic, change difficulty, switch on/off, add one or many, delete. The rows the games read.
 */
type Game = "pantomime" | "dowr";
interface Field {
	name: string;
	label: string;
	help: string;
	type: "bool" | "number" | "text" | "choice";
	choices?: [string, string][];
}
interface Category {
	id: string;
	name: string;
	slug: string;
	icon: string;
	order: number;
	is_active: boolean;
	weight?: string;
	cards?: { all: number; active: number };
}
interface Card {
	id: string;
	category: string;
	text: string;
	difficulty: number;
	is_active: boolean;
	forbidden?: string;
}
interface Overview {
	label: string;
	settings: Record<string, string | number | boolean>;
	settings_fields: Field[];
	categories: Category[];
	category_fields: Field[];
	difficulties: [string, string][];
	icons: string[];
	forbidden: boolean;
}

function Input({ field, value, onChange }: { field: Field; value: unknown; onChange: (v: unknown) => void }) {
	if (field.type === "bool")
		return (
			<label className="ow-check">
				<input type="checkbox" checked={!!value} onChange={(e) => onChange(e.target.checked)} /> {field.label}
			</label>
		);
	return (
		<label className="rt-field">
			<span>{field.label}</span>
			{field.type === "choice" ? (
				<select value={String(value ?? "")} onChange={(e) => onChange(e.target.value)}>
					{(field.choices ?? []).map(([v, l]) => (
						<option key={v} value={v}>
							{l}
						</option>
					))}
				</select>
			) : (
				<input value={String(value ?? "")} inputMode={field.type === "number" ? "decimal" : undefined} dir={field.name === "slug" ? "ltr" : undefined} onChange={(e) => onChange(e.target.value)} />
			)}
			{field.help ? <small className="bd-muted">{field.help}</small> : null}
		</label>
	);
}

export function WordsPage() {
	const [game, setGame] = useState<Game>("pantomime");
	return (
		<OpsShell nav="words" title="کلمه‌های پانتومیم و دُور" need={["settings"]}>
			<div className="ng-chips" role="group" aria-label="بازی">
				{(
					[
						["pantomime", "پانتومیم"],
						["dowr", "دُور"],
					] as [Game, string][]
				).map(([k, label]) => (
					<button key={k} type="button" className="ng-chip" aria-pressed={game === k} onClick={() => setGame(k)}>
						{label}
					</button>
				))}
			</div>
			<GameWords key={game} game={game} />
		</OpsShell>
	);
}

function GameWords({ game }: { game: Game }) {
	const q = useOps<Overview>(`words/${game}/`);
	const d = q.data;
	if (!d) return <LoadState loading={q.isLoading} error={q.error} onRetry={q.refetch} />;
	return (
		<>
			<Cards game={game} d={d} />
			<Topics game={game} d={d} />
			<GameSettings game={game} d={d} />
		</>
	);
}

function GameSettings({ game, d }: { game: Game; d: Overview }) {
	const refresh = useRefresh();
	const [draft, setDraft] = useState<Record<string, unknown>>(d.settings);
	const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
	const save = async () => {
		try {
			await ops(`words/${game}/settings/`, "PUT", draft);
			setMsg({ ok: true, text: "تنظیمات ذخیره شد." });
			refresh();
		} catch (e) {
			setMsg({ ok: false, text: errorText(e) });
		}
	};
	return (
		<Panel title={`تنظیمات ${d.label}`}>
			<div className="ow-grid">
				{d.settings_fields.map((f) => (
					<Input key={f.name} field={f} value={draft[f.name]} onChange={(v) => setDraft((x) => ({ ...x, [f.name]: v }))} />
				))}
			</div>
			<button type="button" className="bd-action" onClick={() => void save()}>
				ذخیرهٔ تنظیمات
			</button>
			{msg ? <Notice tone={msg.ok ? "ok" : "warn"}>{msg.text}</Notice> : null}
		</Panel>
	);
}

function Topics({ game, d }: { game: Game; d: Overview }) {
	const refresh = useRefresh();
	const [open, setOpen] = useState<string | null>(null);
	const [draft, setDraft] = useState<Record<string, unknown>>({});
	const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
	const fields = d.category_fields.map((f) => (f.name === "icon" ? { ...f, type: "choice" as const, choices: d.icons.map((i) => [i, i] as [string, string]) } : f));
	const edit = (c: Category | null) => {
		setMsg(null);
		setOpen(c ? c.id : "new");
		setDraft(c ? { ...c } : { name: "", slug: "", icon: d.icons[0], order: d.categories.length + 1, is_active: true, ...(game === "pantomime" ? { weight: "1.0" } : {}) });
	};
	const save = async () => {
		try {
			if (open === "new") await ops(`words/${game}/categories/`, "POST", draft);
			else await ops(`words/${game}/categories/${open}/`, "PUT", draft);
			setMsg({ ok: true, text: "موضوع ذخیره شد." });
			setOpen(null);
			refresh();
		} catch (e) {
			setMsg({ ok: false, text: errorText(e) });
		}
	};
	const remove = async (c: Category) => {
		if (!window.confirm(`موضوع «${c.name}» پاک شود؟`)) return;
		try {
			await ops(`words/${game}/categories/${c.id}/`, "DELETE");
			setOpen(null);
			refresh();
		} catch (e) {
			setMsg({ ok: false, text: errorText(e) });
		}
	};
	const form = (
		<div className="ow-edit">
			<div className="ow-grid">
				{fields.map((f) => (
					<Input key={f.name} field={f} value={draft[f.name]} onChange={(v) => setDraft((x) => ({ ...x, [f.name]: v }))} />
				))}
			</div>
			<div className="ow-actions">
				<button type="button" className="bd-action" onClick={() => void save()}>
					ذخیره
				</button>
				<button type="button" className="bd-secondary" onClick={() => setOpen(null)}>
					انصراف
				</button>
			</div>
		</div>
	);
	return (
		<Panel title="موضوع‌ها">
			<ul className="ow-list">
				{d.categories.map((c) => (
					<li key={c.id} className={c.is_active ? "" : "ow-off"}>
						<button type="button" className="ow-row" onClick={() => (open === c.id ? setOpen(null) : edit(c))}>
							<b>{c.name}</b>
							<small className="bd-muted">
								{fa(c.cards?.active ?? 0)} کارت فعال از {fa(c.cards?.all ?? 0)}
								{c.weight ? ` · ضریب ${fa(Number(c.weight))}` : ""}
								{c.is_active ? "" : " · خاموش"}
							</small>
							<Icon name="pencil" />
						</button>
						{open === c.id ? (
							<>
								{form}
								<button type="button" className="bd-text-btn ow-delete" onClick={() => void remove(c)}>
									<Icon name="trash-2" /> پاک کردن موضوع
								</button>
							</>
						) : null}
					</li>
				))}
			</ul>
			{open === "new" ? form : (
				<button type="button" className="bd-secondary" onClick={() => edit(null)}>
					<Icon name="plus" /> موضوع تازه
				</button>
			)}
			{msg ? <Notice tone={msg.ok ? "ok" : "warn"}>{msg.text}</Notice> : null}
		</Panel>
	);
}

function Cards({ game, d }: { game: Game; d: Overview }) {
	const refresh = useRefresh();
	const [filter, setFilter] = useState({ category: "", difficulty: "", active: "", q: "", page: 1 });
	const params = new URLSearchParams(Object.entries(filter).filter(([, v]) => v !== "" && v !== 1).map(([k, v]) => [k, String(v)]));
	const list = useOps<{ cards: Card[]; total: number; page: number; pages: number }>(`words/${game}/cards/?${params}`);
	const [open, setOpen] = useState<string | null>(null);
	const [draft, setDraft] = useState<Partial<Card>>({});
	const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
	const [adding, setAdding] = useState({ category: d.categories[0]?.id ?? "", difficulty: d.difficulties[0]?.[0] ?? "1", lines: "" });
	const name = (id: string) => d.categories.find((c) => c.id === id)?.name ?? "";
	const level = (n: number) => d.difficulties.find(([v]) => v === String(n))?.[1] ?? "";
	const save = async () => {
		try {
			await ops(`words/${game}/cards/${open}/`, "PUT", draft);
			setMsg({ ok: true, text: "کارت ذخیره شد." });
			setOpen(null);
			refresh();
		} catch (e) {
			setMsg({ ok: false, text: errorText(e) });
		}
	};
	const remove = async (c: Card) => {
		if (!window.confirm(`کارت «${c.text}» پاک شود؟`)) return;
		try {
			await ops(`words/${game}/cards/${c.id}/`, "DELETE");
			setOpen(null);
			refresh();
		} catch (e) {
			setMsg({ ok: false, text: errorText(e) });
		}
	};
	const add = async () => {
		try {
			const r = await ops<{ added: Card[]; problems: string[] }>(`words/${game}/cards/`, "POST", adding);
			setMsg({ ok: !r.problems.length, text: `${fa(r.added.length)} کارت اضافه شد.${r.problems.length ? ` ${r.problems.join(" · ")}` : ""}` });
			setAdding((a) => ({ ...a, lines: "" }));
			refresh();
		} catch (e) {
			setMsg({ ok: false, text: errorText(e) });
		}
	};
	const set = (k: keyof typeof filter, v: string | number) => setFilter((f) => ({ ...f, [k]: v, ...(k === "page" ? {} : { page: 1 }) }));
	return (
		<Panel title={`کارت‌های ${d.label}`}>
			<div className="ow-filters">
				<select value={filter.category} onChange={(e) => set("category", e.target.value)} aria-label="موضوع">
					<option value="">همهٔ موضوع‌ها</option>
					{d.categories.map((c) => (
						<option key={c.id} value={c.id}>
							{c.name}
						</option>
					))}
				</select>
				<select value={filter.difficulty} onChange={(e) => set("difficulty", e.target.value)} aria-label="سختی">
					<option value="">همهٔ سختی‌ها</option>
					{d.difficulties.map(([v, l]) => (
						<option key={v} value={v}>
							{l}
						</option>
					))}
				</select>
				<select value={filter.active} onChange={(e) => set("active", e.target.value)} aria-label="وضعیت">
					<option value="">روشن و خاموش</option>
					<option value="1">فقط روشن</option>
					<option value="0">فقط خاموش</option>
				</select>
				<input value={filter.q} placeholder="جستجوی کلمه" onChange={(e) => set("q", e.target.value)} />
			</div>
			<LoadState loading={list.isLoading} error={list.error} onRetry={list.refetch} />
			{list.data && !list.data.cards.length ? <EmptyState icon="search" title="کارتی پیدا نشد" text="فیلترها را عوض کن یا کارت تازه اضافه کن." /> : null}
			<ul className="ow-list">
				{(list.data?.cards ?? []).map((c) => (
					<li key={c.id} className={c.is_active ? "" : "ow-off"}>
						<button type="button" className="ow-row" onClick={() => {
							setMsg(null);
							if (open === c.id) setOpen(null);
							else {
								setOpen(c.id);
								setDraft({ ...c });
							}
						}}>
							<b>{c.text}</b>
							<small className="bd-muted">
								{name(c.category)} · {level(c.difficulty)}
								{c.forbidden ? ` · ممنوعه: ${c.forbidden}` : ""}
								{c.is_active ? "" : " · خاموش"}
							</small>
							<Icon name="pencil" />
						</button>
						{open === c.id ? (
							<div className="ow-edit">
								<div className="ow-grid">
									<label className="rt-field">
										<span>متن</span>
										<input value={draft.text ?? ""} onChange={(e) => setDraft((x) => ({ ...x, text: e.target.value }))} />
									</label>
									{d.forbidden ? (
										<label className="rt-field">
											<span>سه کلمهٔ ممنوعه (با ، جدا)</span>
											<input value={draft.forbidden ?? ""} onChange={(e) => setDraft((x) => ({ ...x, forbidden: e.target.value }))} />
										</label>
									) : null}
									<label className="rt-field">
										<span>موضوع</span>
										<select value={draft.category} onChange={(e) => setDraft((x) => ({ ...x, category: e.target.value }))}>
											{d.categories.map((t) => (
												<option key={t.id} value={t.id}>
													{t.name}
												</option>
											))}
										</select>
									</label>
									<label className="rt-field">
										<span>سختی</span>
										<select value={String(draft.difficulty)} onChange={(e) => setDraft((x) => ({ ...x, difficulty: Number(e.target.value) }))}>
											{d.difficulties.map(([v, l]) => (
												<option key={v} value={v}>
													{l}
												</option>
											))}
										</select>
									</label>
									<label className="ow-check">
										<input type="checkbox" checked={!!draft.is_active} onChange={(e) => setDraft((x) => ({ ...x, is_active: e.target.checked }))} /> روشن (در بازی می‌آید)
									</label>
								</div>
								<div className="ow-actions">
									<button type="button" className="bd-action" onClick={() => void save()}>
										ذخیره
									</button>
									<button type="button" className="bd-text-btn ow-delete" onClick={() => void remove(c)}>
										<Icon name="trash-2" /> پاک کردن
									</button>
								</div>
							</div>
						) : null}
					</li>
				))}
			</ul>
			{list.data && list.data.pages > 1 ? (
				<div className="ow-pages">
					<button type="button" className="bd-secondary" disabled={filter.page <= 1} onClick={() => set("page", filter.page - 1)}>
						قبلی
					</button>
					<span>
						صفحهٔ {fa(list.data.page)} از {fa(list.data.pages)} · {fa(list.data.total)} کارت
					</span>
					<button type="button" className="bd-secondary" disabled={filter.page >= list.data.pages} onClick={() => set("page", filter.page + 1)}>
						بعدی
					</button>
				</div>
			) : list.data ? (
				<small className="bd-muted">{fa(list.data.total)} کارت</small>
			) : null}
			<div className="ow-add">
				<b>افزودن کارت</b>
				<div className="ow-grid">
					<label className="rt-field">
						<span>موضوع</span>
						<select value={adding.category} onChange={(e) => setAdding((a) => ({ ...a, category: e.target.value }))}>
							{d.categories.map((t) => (
								<option key={t.id} value={t.id}>
									{t.name}
								</option>
							))}
						</select>
					</label>
					<label className="rt-field">
						<span>سختی</span>
						<select value={adding.difficulty} onChange={(e) => setAdding((a) => ({ ...a, difficulty: e.target.value }))}>
							{d.difficulties.map(([v, l]) => (
								<option key={v} value={v}>
									{l}
								</option>
							))}
						</select>
					</label>
				</div>
				<label className="rt-field">
					<span>{d.forbidden ? "هر خط یک کارت: «کلمه | ممنوعه۱، ممنوعه۲، ممنوعه۳»" : "هر خط یک کارت"}</span>
					<textarea rows={4} value={adding.lines} placeholder={d.forbidden ? "یخچال | سرد، آشپزخانه، برق" : "قورمه‌سبزی"} onChange={(e) => setAdding((a) => ({ ...a, lines: e.target.value }))} />
				</label>
				<button type="button" className="bd-action" disabled={!adding.lines.trim() || !adding.category} onClick={() => void add()}>
					<Icon name="plus" /> افزودن
				</button>
			</div>
			{msg ? <Notice tone={msg.ok ? "ok" : "warn"}>{msg.text}</Notice> : null}
		</Panel>
	);
}
