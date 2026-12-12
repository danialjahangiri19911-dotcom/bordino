"use client";

import { useEffect, useRef, useState } from "react";

import axios from "axios";
import Link from "next/link";
import { useRouter } from "next/navigation";

import Icon, { type IconName } from "../../Icon";
import { fa } from "../../format";
import { LoadState, Notice } from "../../ui";
import { GM } from "../CreatorShell";
import { type GameSummary, type Template, createGame, useMyGames, useTemplates } from "../api";
import { KIND_LABEL, TEMPLATE_KIND } from "./flow";

import { call, gameErrorMessage } from "@/api/games/request";

/** One «شخصی‌سازی» = one draft (2026-12-11). A second tap while the first is on its way gets the same
 * answer; when the connection drops before an answer, the game may still have been made: the list is
 * read before anything is tried again, and a draft of this template made just now is opened instead. */
const inflight = new Map<string, Promise<string>>();

export function createPersonalOnce(template: string | null): Promise<string> {
	const key = template ?? "";
	const running = inflight.get(key);
	if (running) return running;
	const started = Date.now();
	const job = (async () => {
		try {
			return (await createGame("personal", template)).game.id;
		} catch (e) {
			if (!axios.isAxiosError(e) || e.response) throw e; // (the server answered: nothing was made)
			const { games } = await call<{ games: GameSummary[] }>("get", "gm/games/");
			const made = games
				.filter((g) => g.category === "personal" && g.template === key && g.status === "draft")
				.filter((g) => new Date(g.create_time).getTime() >= started - 120_000)
				.sort((a, b) => b.create_time.localeCompare(a.create_time))[0];
			if (made) return made.id;
			throw e;
		}
	})();
	inflight.set(key, job);
	void job.catch(() => undefined).finally(() => inflight.delete(key));
	return job;
}

/** Step 1 of a personal game: the experiences to start from. Playing a sample creates nothing;
 * «شخصی‌سازی این قالب» makes the creator's own, separate draft. */
export default function TemplatePicker({ compact = false, suggested = null }: { compact?: boolean; suggested?: string | null }) {
	const templates = useTemplates();
	const games = useMyGames();
	const router = useRouter();
	const [busy, setBusy] = useState<string | null>(null);
	const [problem, setProblem] = useState<string | null>(null);
	const root = useRef<HTMLDivElement>(null);
	useEffect(() => {
		if (suggested) root.current?.querySelector(`[data-template="${CSS.escape(suggested)}"]`)?.scrollIntoView({ block: "center" });
	}, [suggested, templates.data]);
	const list = (templates.data?.result?.templates ?? []).filter((t) => t.category === "personal");
	const drafts = (games.data?.result?.games ?? []).filter((g) => g.category === "personal" && ["draft", "changes_requested", "rejected"].includes(g.status));
	const make = async (template: string | null) => {
		if (busy) return;
		setBusy(template ?? "");
		setProblem(null);
		try {
			const id = await createPersonalOnce(template);
			router.push(GM.game(id));
		} catch (e) {
			setProblem(gameErrorMessage(e));
			setBusy(null);
		}
	};
	return (
		<div ref={root} className={`gmb-templates${compact ? " gmb-templates-compact" : ""}`}>
			<LoadState loading={templates.isLoading} error={templates.error} onRetry={templates.refetch} />
			<ul className="gmb-template-grid" aria-label="تجربه‌های آماده">
				{list.map((t) => (
					<TemplateCard
						key={t.id}
						t={t}
						busy={busy}
						suggested={t.id === suggested}
						draft={drafts.find((g) => g.template === t.id)}
						// (2026-12-12) a template with «برای کیه؟» questions starts there
						onMake={() => (t.form ? router.push(GM.quick(t.id)) : void make(t.id))}
					/>
				))}
				{!compact ? (
					<li className="bd-step gmb-template gmb-template-blank">
						<span className="gmb-template-icon" aria-hidden="true">
							<Icon name="plus" />
						</span>
						<h3>از صفر بساز</h3>
						<p>مرحله‌ها را خودت می‌چینی: سؤال، چندگزینه‌ای یا یک پیام.</p>
						<span className="gmb-template-actions">
							<button type="button" className="bd-secondary" disabled={busy !== null} aria-busy={busy === ""} onClick={() => void make(null)}>
								{busy === "" ? <Icon name="loader-circle" className="bd-spin" /> : <Icon name="pencil" />} شروع خالی
							</button>
						</span>
					</li>
				) : null}
			</ul>
			{problem ? <Notice>{problem}</Notice> : null}
		</div>
	);
}

function TemplateCard({ t, busy, suggested, draft, onMake }: { t: Template; busy: string | null; suggested: boolean; draft?: GameSummary; onMake: () => void }) {
	const kind = TEMPLATE_KIND[t.id];
	const titleId = `gmb-t-${t.id}`;
	return (
		<li className={`bd-step gmb-template${suggested ? " gmb-template-suggested" : ""}`} aria-labelledby={titleId} data-template={t.id}>
			<span className="gmb-template-icon" aria-hidden="true">
				<Icon name={(t.icon as IconName) ?? "sparkles"} />
			</span>
			{kind ? <span className={`bd-tag gmb-kind gmb-kind-${kind}`}>{KIND_LABEL[kind]}</span> : null}
			<h3 id={titleId}>{t.name}</h3>
			<p>{t.summary}</p>
			<small className="gmb-template-meta">
				<Icon name="list" /> {fa(t.stages)} مرحله،{" "}<Icon name="lock-keyhole" /> فقط با لینک خصوصی
			</small>
			{draft ? (
				<Link className="gmb-template-draft" href={GM.game(draft.id)}>
					<Icon name="pencil" /> یک پیش‌نویس از این قالب داری؛ ادامه‌اش بده
				</Link>
			) : null}
			<span className="gmb-template-actions">
				{t.sample ? (
					<Link className="bd-secondary" href={`/pwa/gm/sample/${encodeURIComponent(t.id)}`} aria-describedby={titleId}>
						<Icon name="play" /> اول خودت بازی کن
					</Link>
				) : null}
				<button type="button" className="bd-action" disabled={busy !== null} aria-busy={busy === t.id} aria-describedby={titleId} onClick={onMake}>
					{busy === t.id ? <Icon name="loader-circle" className="bd-spin" /> : <Icon name="sparkles" />} {t.form ? "همین را می‌خواهم" : "شخصی‌سازی این قالب"}
				</button>
			</span>
		</li>
	);
}
