"use client";

import { useEffect, useState } from "react";

import Link from "next/link";
import { useRouter } from "next/navigation";

import Icon, { type IconName } from "../../Icon";
import { fa } from "../../format";
import { LoadState, Notice } from "../../ui";
import { GM } from "../CreatorShell";
import { type Template, useMyGames, useTemplateSample, useTemplates } from "../api";
import { KIND_LABEL, TEMPLATE_KIND } from "./flow";
import LocalPlay from "./LocalPlay";
import { createPersonalOnce } from "./TemplatePicker";

import { gameErrorMessage } from "@/api/games/request";

const BLANK = "__blank";

/**
 * Step 1 of a personal game (2026-12-12, after joygram.io): every template as a button, the chosen one
 * playing right below (its sample: nothing is created), and one way on — «همین را می‌خواهم» opens its
 * «برای کیه؟» questions. «از صفر» keeps the empty game and the full editor.
 */
export default function QuickPicker({ suggested, onOther }: { suggested: string | null; onOther: () => void }) {
	const templates = useTemplates();
	const games = useMyGames();
	const router = useRouter();
	const list = (templates.data?.result?.templates ?? []).filter((t) => t.category === "personal");
	const [picked, setPicked] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);
	const [problem, setProblem] = useState<string | null>(null);
	const current = picked ?? (suggested && list.some((t) => t.id === suggested) ? suggested : list[0]?.id ?? null);
	const t = list.find((x) => x.id === current);
	const pick = (id: string) => {
		setPicked(id);
		setProblem(null);
		// (back from «برای کیه؟» comes to the same template)
		window.history.replaceState(window.history.state, "", `${GM.create}?template=${encodeURIComponent(id)}`);
	};
	const drafts = (games.data?.result?.games ?? []).filter((g) => g.category === "personal" && ["draft", "changes_requested", "rejected"].includes(g.status));
	const draft = t ? drafts.find((g) => g.template === t.id) : undefined;
	const blank = async () => {
		if (busy) return;
		setBusy(true);
		setProblem(null);
		try {
			router.push(GM.game(await createPersonalOnce(null)));
		} catch (e) {
			setProblem(gameErrorMessage(e));
			setBusy(false);
		}
	};
	return (
		<div className="gmq gmq-pick">
			<p className="gmq-count">قدم ۱ از ۳</p>
			<h2 className="gmq-title">یک قالب انتخاب کن</h2>
			<LoadState loading={templates.isLoading} error={templates.error} onRetry={templates.refetch} />
			<div className="gmq-pick-grid">
				<div className="gmq-pick-side">
					<div className="gmq-chips" role="radiogroup" aria-label="قالب‌ها">
						{list.map((x) => (
							<button key={x.id} type="button" role="radio" aria-checked={x.id === current} className="gmq-chip" onClick={() => pick(x.id)}>
								<Icon name={(x.icon as IconName) ?? "sparkles"} /> {x.name}
							</button>
						))}
						{list.length ? (
							<button type="button" role="radio" aria-checked={current === BLANK} className="gmq-chip gmq-chip-blank" onClick={() => pick(BLANK)}>
								<Icon name="plus" /> از صفر
							</button>
						) : null}
					</div>
					{t ? <About t={t} /> : null}
					{current === BLANK ? (
						<div className="gmq-about">
							<p>مرحله‌ها را خودت می‌چینی: سؤال، چندگزینه‌ای یا یک پیام. برای کسی که می‌خواهد همه‌چیز را خودش بنویسد.</p>
						</div>
					) : null}
					{draft ? (
						<Link className="gmb-template-draft" href={GM.game(draft.id)}>
							<Icon name="pencil" /> یک پیش‌نویس از این قالب داری؛ ادامه‌اش بده
						</Link>
					) : null}
					<div className="gmq-cta">
						{current === BLANK ? (
							<button type="button" className="bd-action gmq-go" disabled={busy} aria-busy={busy} onClick={() => void blank()}>
								{busy ? <Icon name="loader-circle" className="bd-spin" /> : <Icon name="pencil" />} شروع خالی
							</button>
						) : t ? (
							<Link className="bd-action gmq-go" href={t.form ? GM.quick(t.id) : GM.create}>
								همین را می‌خواهم <Icon name="arrow-left" />
							</Link>
						) : null}
					</div>
					{problem ? <Notice>{problem}</Notice> : null}
				</div>
				{t ? <Demo key={t.id} t={t} /> : null}
			</div>
			<button type="button" className="bd-text-btn gmq-other" onClick={onOther}>
				برای کسب‌وکار یا گنج‌یابی شهری می‌سازی؟
			</button>
		</div>
	);
}

function About({ t }: { t: Template }) {
	const kind = TEMPLATE_KIND[t.id];
	return (
		<div className="gmq-about">
			<p>{t.summary}</p>
			<small className="gmb-template-meta">
				{kind ? <span className={`bd-tag gmb-kind gmb-kind-${kind}`}>{KIND_LABEL[kind]}</span> : null}
				<Icon name="list" /> {fa(t.stages)} مرحله، <Icon name="lock-keyhole" /> فقط با لینک خصوصی
			</small>
		</div>
	);
}

/** The template's sample in a phone, playable right here. */
function Demo({ t }: { t: Template }) {
	const sample = useTemplateSample(t.id);
	const [round, setRound] = useState(0);
	const d = sample.data?.result?.definition;
	useEffect(() => setRound(0), [t.id]);
	if (!t.sample) return null;
	return (
		<figure className="gmq-demo" aria-label={`نمونهٔ «${t.name}»`}>
			<figcaption>
				<Icon name="smartphone" /> نمونه رو همین‌جا بازی کن؛ چیزی ساخته نمی‌شه.
				<button type="button" className="bd-text-btn" onClick={() => setRound((n) => n + 1)}>
					<Icon name="rotate-ccw" /> از اول
				</button>
			</figcaption>
			<div className="gmb-phone gmq-phone">
				<div className="gmb-phone-screen gmq-phone-screen">
					<LoadState loading={sample.isLoading} error={sample.error} onRetry={sample.refetch} />
					{d ? <LocalPlay key={round} definition={d} compact /> : null}
				</div>
			</div>
		</figure>
	);
}
