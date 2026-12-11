"use client";

import Icon from "../../Icon";
import { fa } from "../../format";
import type { Definition, Stage } from "../api";

export type PreviewFocus = { kind: "start" } | { kind: "stage"; id: string } | { kind: "end" };

/** What the player sees of the part being edited, as they would see it (2026-12-11): the invitation
 * and its start, one stage, or the ending. Drawn from the draft on screen, so it follows every key. */
export default function Preview({ d, focus, title = "پیش‌نمایش" }: { d: Definition; focus: PreviewFocus; title?: string }) {
	const index = focus.kind === "stage" ? d.stages.findIndex((s) => s.id === focus.id) : -1;
	const stage = index >= 0 ? d.stages[index] : undefined;
	return (
		<figure className="gmb-preview" aria-label={title}>
			<figcaption className="gmb-preview-cap">
				<Icon name="smartphone" /> {title}
				<small>{stage ? `مرحلهٔ ${fa(index + 1)} از ${fa(d.stages.length)}` : focus.kind === "end" ? "پایان" : "شروع"}</small>
			</figcaption>
			<div className="gmb-phone">
				<div className="gmb-phone-screen" aria-live="polite">
					{stage ? <StageView stage={stage} n={index + 1} total={d.stages.length} /> : focus.kind === "end" ? <EndView d={d} /> : <StartView d={d} />}
				</div>
			</div>
		</figure>
	);
}

function StartView({ d }: { d: Definition }) {
	return (
		<div className="gmb-pv">
			<span className="gmb-pv-tag">
				<Icon name="gift" /> یک چالش برای تو{d.presenter ? ` از طرف ${d.presenter}` : ""}
			</span>
			<h4>{d.title || <span className="gmb-pv-empty">عنوان بازی</span>}</h4>
			<p className="gmb-pv-story">{d.story || <span className="gmb-pv-empty">متن شروع اینجا دیده می‌شود.</span>}</p>
			<small className="gmb-pv-meta">{fa(d.stages.length)} مرحله</small>
			<span className="gmb-pv-btn">شروع</span>
		</div>
	);
}

function StageView({ stage: s, n, total }: { stage: Stage; n: number; total: number }) {
	const t = s.type;
	return (
		<div className="gmb-pv">
			<div className="gmb-pv-progress" aria-hidden="true">
				<span style={{ inlineSize: `${(100 * (n - 1)) / Math.max(1, total)}%` }} />
			</div>
			<small className="gmb-pv-meta">مرحلهٔ {fa(n)} از {fa(total)}</small>
			{s.title ? <h4>{s.title}</h4> : null}
			{s.text ? <p className="gmb-pv-story">{s.text}</p> : !s.title ? <p className="gmb-pv-empty">متن این مرحله…</p> : null}
			{s.image ? <img className="gmb-pv-img" src={`/media/${s.image}`} alt="" /> : null}
			{s.question ? <p className="gmb-pv-q">{s.question}</p> : null}
			{t === "choice" || t === "reveal" ? (
				<div className="gmb-pv-options">
					{(s.options.filter(Boolean).length ? s.options.filter(Boolean) : ["گزینهٔ ۱", "گزینهٔ ۲"]).map((o, i) => (
						<span key={i} className="gmb-pv-option">
							{o}
						</span>
					))}
				</div>
			) : null}
			{t === "question" || t === "puzzle" || t === "staff" ? (
				<span className="gmb-pv-input">{t === "staff" ? "کدی که کارکنان می‌گویند" : s.answer_type === "number" ? "جواب (عدد)" : "جوابت را بنویس"}</span>
			) : null}
			{t === "qr" ? (
				<span className="gmb-pv-btn">
					<Icon name="qr-code" /> اسکن QR محل
				</span>
			) : t === "location" ? (
				<span className="gmb-pv-btn">
					<Icon name="map-pin" /> رسیدم
				</span>
			) : t === "media" || t === "reward" ? (
				<>
					{t === "reward" && s.coupon ? <p className="gmb-pv-gift">{s.coupon}</p> : null}
					<span className="gmb-pv-btn">{s.continue || "ادامه"}</span>
				</>
			) : t !== "choice" && t !== "reveal" ? (
				<span className="gmb-pv-btn">ثبت</span>
			) : null}
			{s.hints.length ? (
				<span className="gmb-pv-hint">
					<Icon name="lightbulb" /> راهنمایی ({fa(s.hints.length)})
				</span>
			) : null}
		</div>
	);
}

function EndView({ d }: { d: Definition }) {
	return (
		<div className="gmb-pv gmb-pv-end">
			<Icon name="party-popper" />
			<p className="gmb-pv-story">{d.completion_message || <span className="gmb-pv-empty">پیام پایانی تو اول از همه دیده می‌شود.</span>}</p>
			<span className="gmb-pv-link">تو هم برای دوستت بساز</span>
		</div>
	);
}
