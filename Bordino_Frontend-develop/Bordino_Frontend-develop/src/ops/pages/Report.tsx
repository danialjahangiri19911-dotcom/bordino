"use client";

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
	return (
		<OpsShell nav="performance" title="گزارش کارایی">
			<p className="bd-muted">نتیجهٔ آزمون‌های سرعت و ظرفیت (روی نسخهٔ جداگانهٔ آزمایشی، نه سرور اصلی). متن گزارش انگلیسی است.</p>
			<LoadState loading={q.isLoading} error={q.error} onRetry={q.refetch} />
			{q.data && !q.data.html ? <EmptyState icon="file-text" title="گزارشی نیست" text="هنوز گزارشی روی سرور نیست." /> : null}
			{q.data?.html ? <iframe className="ops-report-frame" title="گزارش کارایی" sandbox="allow-scripts" srcDoc={q.data.html} /> : null}
		</OpsShell>
	);
}
