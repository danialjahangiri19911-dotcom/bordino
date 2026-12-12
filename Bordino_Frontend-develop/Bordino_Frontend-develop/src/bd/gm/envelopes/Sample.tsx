"use client";

import { useState } from "react";

import Link from "next/link";
import { useRouter } from "next/navigation";

import Icon from "../../Icon";
import { LoadState, Notice } from "../../ui";
import CreatorShell, { GM } from "../CreatorShell";
import { useTemplateSample, useTemplates } from "../api";
import { createPersonalOnce } from "../builder/TemplatePicker";
import LocalPlay from "../builder/LocalPlay";

import { gameErrorMessage } from "@/api/games/request";

/** «نمونه رو بازی کن» (2026-12-05): the template's sample, played as the recipient would — in this
 * browser, nothing created or saved. «برای خودمون بساز» makes the creator's own copy. */
export function TemplateSample({ templateKey }: { templateKey: string }) {
	const sample = useTemplateSample(templateKey);
	const router = useRouter();
	const [busy, setBusy] = useState(false);
	const [problem, setProblem] = useState<string | null>(null);
	const d = sample.data?.result?.definition;
	const hasForm = !!useTemplates().data?.result?.templates?.find((t) => t.id === templateKey)?.form;
	const make = async () => {
		setBusy(true);
		setProblem(null);
		try {
			// (2026-12-12) its «برای کیه؟» questions; the one-draft guard for any other
			if (hasForm) router.push(GM.quick(templateKey));
			else router.replace(GM.game(await createPersonalOnce(templateKey)));
		} catch (e) {
			setProblem(gameErrorMessage(e));
			setBusy(false);
		}
	};
	return (
		<CreatorShell nav="create" title={d?.title ?? "نمونهٔ بازی"}>
			<LoadState loading={sample.isLoading} error={sample.error} onRetry={sample.refetch} />
			{d
				? (() => {
						const banner = (
							<div className="env-banner">
								<Icon name="eye" />
								<span>این یه نمونه‌ست؛ چیزی ساخته یا ذخیره نمی‌شه.</span>
								<button type="button" className="bd-action" disabled={busy} onClick={() => void make()}>
									{busy ? <Icon name="loader-circle" className="bd-spin" /> : <Icon name="pencil" />} {hasForm ? "همین را می‌خواهم" : "شخصی‌سازی این قالب"}
								</button>
							</div>
						);
						return <LocalPlay definition={d} banner={banner} endAction={banner} endText="نمونه تمام شد. می‌خواهی همین را برای دوستت شخصی کنی؟" />;
					})()
				: null}
			{problem ? <Notice>{problem}</Notice> : null}
			<Link className="my-back" href={`${GM.create}?template=${encodeURIComponent(templateKey)}`}>
				<Icon name="arrow-left" /> برگشت به قالب‌ها
			</Link>
		</CreatorShell>
	);
}
