"use client";

import { useEffect, useRef, useState } from "react";

import { EmptyState, LoadState } from "@/bd/ui";

import OpsShell from "../Shell";
import { useOps } from "../client";

/**
 * «گزارش کارایی»: the performance-test dashboard, for the owners only (the server checks; signed in
 * with the admin app's SMS code). Shown in a sandboxed frame: its own charts may run, but it cannot
 * reach this page, its storage or the admin session.
 */
export function PerfReportPage() {
	const q = useOps<{ html: string | null }>("perf-report/");
	const frame = useRef<HTMLIFrameElement>(null);
	const [height, setHeight] = useState<number | null>(null);
	// The dashboard posts its height; the frame takes it, so the page scrolls once (no box within a box).
	useEffect(() => {
		const onMessage = (e: MessageEvent) => {
			if (e.source !== frame.current?.contentWindow) return;
			const h = Number((e.data as { perfHeight?: unknown } | null)?.perfHeight);
			if (Number.isFinite(h) && h > 200) setHeight(Math.min(Math.ceil(h) + 4, 40_000));
		};
		window.addEventListener("message", onMessage);
		return () => window.removeEventListener("message", onMessage);
	}, []);
	return (
		<OpsShell nav="performance" title="گزارش کارایی">
			<p className="bd-muted">نتیجهٔ آزمون‌های سرعت و ظرفیت (روی نسخهٔ جداگانهٔ آزمایشی، نه سرور اصلی). متن گزارش انگلیسی است.</p>
			<LoadState loading={q.isLoading} error={q.error} onRetry={q.refetch} />
			{q.data && !q.data.html ? <EmptyState icon="file-text" title="گزارشی نیست" text="هنوز گزارشی روی سرور نیست." /> : null}
			{q.data?.html ? <iframe ref={frame} className="ops-report-frame" title="گزارش کارایی" sandbox="allow-scripts" srcDoc={q.data.html} style={height ? { height } : undefined} /> : null}
		</OpsShell>
	);
}
