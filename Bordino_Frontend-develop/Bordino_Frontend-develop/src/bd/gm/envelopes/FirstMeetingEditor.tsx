"use client";

import { useState } from "react";

import Icon from "../../Icon";
import { LoadState, Notice, Panel } from "../../ui";
import { type Definition, type FirstMeetingCatalog, type FirstMeetingChoices, buildFirstMeeting, useTemplateSample } from "../api";
import { LocalEnvelopes } from "./adapters";

import { gameErrorMessage } from "@/api/games/request";

/**
 * «اولین دیدار، از اون طرف میز»: the creator's three easy decisions (2026-12-05). Everything starts
 * filled in; picking a feeling or a memory brings its own matching note (so the note never says
 * something else), which stays editable. The invitations: one or more, each editable, and what the
 * player can end up seeing is listed. One optional private line. «از نگاه بازیکن ببین» plays it as the
 * recipient would — built by the server from these very choices, nothing saved — and coming back keeps
 * every edit (they live in the draft, autosaved as usual).
 */
export default function FirstMeetingEditor({
	choices,
	title,
	locked,
	problems,
	onChange,
	onTitle,
	onNext,
}: {
	choices: FirstMeetingChoices;
	title: string;
	locked: boolean;
	problems: Record<string, string>;
	onChange: (next: FirstMeetingChoices) => void;
	onTitle: (title: string) => void;
	onNext: () => void;
}) {
	const sample = useTemplateSample("first_meeting");
	const catalog = sample.data?.result?.catalog;
	const [preview, setPreview] = useState<Definition | null>(null);
	const [opening, setOpening] = useState(false);
	const [problem, setProblem] = useState<string | null>(null);

	if (!catalog) return <LoadState loading={sample.isLoading} error={sample.error} onRetry={sample.refetch} />;

	const set = (patch: Partial<FirstMeetingChoices>) => onChange({ ...choices, ...patch });
	const enabled = catalog.invites.filter((i) => choices.invites[i.key]?.on);

	const look = async () => {
		setOpening(true);
		setProblem(null);
		try {
			setPreview((await buildFirstMeeting(choices, title)).definition);
			window.scrollTo({ top: 0, behavior: "smooth" });
		} catch (e) {
			setProblem(gameErrorMessage(e));
		} finally {
			setOpening(false);
		}
	};

	if (preview) {
		return (
			<LocalEnvelopes
				definition={preview}
				remix={null}
				banner={
					<div className="env-banner">
						<Icon name="eye" />
						<span>این همون چیزیه که اون می‌بینه؛ چیزی ثبت نمی‌شه.</span>
						<button type="button" className="bd-secondary" onClick={() => setPreview(null)}>
							<Icon name="pencil" /> برگشت به ویرایش
						</button>
					</div>
				}
			/>
		);
	}

	return (
		<div className="fm-editor">
			<Panel title="همه‌چیز آماده‌ست؛ فقط سه تا انتخاب">
				<p className="bd-muted fm-lead">
					همین الان هم می‌شه فرستادش. اگه بخوای، این سه تا رو مال خودت کن. هر انتخاب یه متن آماده هم داره که می‌تونی تغییرش بدی.
				</p>
				<button type="button" className="bd-secondary fm-look" disabled={opening} onClick={() => void look()}>
					<Icon name={opening ? "loader-circle" : "eye"} className={opening ? "bd-spin" : undefined} /> از نگاه بازیکن ببین
				</button>
				{problem ? <Notice>{problem}</Notice> : null}
			</Panel>

			<Decision
				number={1}
				title={catalog.prompts.feeling}
				hint="بازیکن اول حس خودش رو انتخاب می‌کنه؛ بعد این توی پاکت تو باز می‌شه."
				options={catalog.feelings}
				value={choices.feeling}
				note={choices.feeling_note}
				locked={locked}
				onPick={(key) => set({ feeling: key, feeling_note: catalog.feelings.find((f) => f.key === key)?.note ?? "" })}
				onNote={(feeling_note) => set({ feeling_note })}
			/>

			<Decision
				number={2}
				title={catalog.prompts.memory}
				hint="بازیکن حدس می‌زنه؛ هر حدسی بزنه، انتخاب واقعی تو و این یادداشت رو می‌بینه."
				options={catalog.memories}
				value={choices.memory}
				note={choices.memory_note}
				locked={locked}
				onPick={(key) => set({ memory: key, memory_note: catalog.memories.find((m) => m.key === key)?.note ?? "" })}
				onNote={(memory_note) => set({ memory_note })}
			/>

			<Panel title={`۳. ${catalog.prompts.invites}`}>
				<p className="bd-muted">فقط قرارهایی رو روشن کن که واقعاً می‌تونی براش بذاری. بازیکن از بین همین‌ها انتخاب می‌کنه.</p>
				<ul className="fm-invites">
					{catalog.invites.map((inv) => {
						const mine = choices.invites[inv.key] ?? { on: false, text: inv.text };
						return (
							<li key={inv.key} className={mine.on ? "fm-on" : ""}>
								<label className="fm-switch">
									<input
										type="checkbox"
										checked={mine.on}
										disabled={locked}
										onChange={(e) => set({ invites: { ...choices.invites, [inv.key]: { ...mine, on: e.target.checked } } })}
									/>
									<b>{inv.label}</b>
								</label>
								{mine.on ? (
									<textarea
										rows={3}
										maxLength={600}
										value={mine.text}
										disabled={locked}
										aria-label={`پیام قرار «${inv.label}»`}
										onChange={(e) => set({ invites: { ...choices.invites, [inv.key]: { ...mine, text: e.target.value } } })}
									/>
								) : null}
							</li>
						);
					})}
				</ul>
				{problems["first_meeting.invites"] ? <Notice>{problems["first_meeting.invites"]}</Notice> : null}
				{enabled.length ? (
					<div className="fm-outcomes">
						<b>چیزی که بازیکن می‌تونه ببینه</b>
						{enabled.length === 1 ? (
							<p>
								فقط یه قرار روشنه؛ پاکت سوم با «{catalog.prompts.one_invite}» باز می‌شه و با زدن «قرارمون رو ببین» این رو می‌بینه:
							</p>
						) : (
							<p>پاکت سوم می‌پرسه «{catalog.prompts.many_invites}» و هر انتخاب، قرار خودش رو نشون می‌ده:</p>
						)}
						<ul>
							{enabled.map((inv) => (
								<li key={inv.key}>
									<small>{inv.label}</small>
									<span>{choices.invites[inv.key]?.text || inv.text}</span>
								</li>
							))}
						</ul>
					</div>
				) : null}
			</Panel>

			<Panel title="یه جملهٔ خصوصی (اختیاری)">
				<label className="rt-field">
					<span>{catalog.prompts.secret}</span>
					<textarea
						rows={2}
						maxLength={300}
						value={choices.secret}
						disabled={locked}
						placeholder="اگه بنویسی، آخر بازی کنار یادداشت تولد نشونش می‌دیم."
						onChange={(e) => set({ secret: e.target.value })}
					/>
				</label>
				<label className="rt-field">
					<span>اسم بازی</span>
					<input value={title} maxLength={120} disabled={locked} onChange={(e) => onTitle(e.target.value)} />
				</label>
			</Panel>

			<div className="fm-next">
				<button type="button" className="bd-secondary" disabled={opening} onClick={() => void look()}>
					<Icon name="eye" /> از نگاه بازیکن ببین
				</button>
				<button type="button" className="bd-action" onClick={onNext}>
					بعدی: ارسال و لینک بازی <Icon name="arrow-left" />
				</button>
			</div>
		</div>
	);
}

function Decision({
	number,
	title,
	hint,
	options,
	value,
	note,
	locked,
	onPick,
	onNote,
}: {
	number: number;
	title: string;
	hint: string;
	options: FirstMeetingCatalog["feelings"];
	value: string;
	note: string;
	locked: boolean;
	onPick: (key: string) => void;
	onNote: (note: string) => void;
}) {
	const prepared = options.find((o) => o.key === value)?.note ?? "";
	return (
		<Panel title={`${["۱", "۲", "۳"][number - 1]}. ${title}`}>
			<p className="bd-muted">{hint}</p>
			<div className="ng-chips fm-chips" role="group" aria-label={title}>
				{options.map((o) => (
					<button key={o.key} type="button" aria-pressed={value === o.key} className="ng-chip" disabled={locked} onClick={() => onPick(o.key)}>
						{o.label}
					</button>
				))}
			</div>
			<label className="rt-field">
				<span>یادداشت تو</span>
				<textarea rows={3} maxLength={600} value={note} disabled={locked} onChange={(e) => onNote(e.target.value)} />
			</label>
			{note !== prepared ? (
				<button type="button" className="bd-text-btn fm-reset" disabled={locked} onClick={() => onNote(prepared)}>
					برگردون به متن آماده
				</button>
			) : null}
		</Panel>
	);
}
