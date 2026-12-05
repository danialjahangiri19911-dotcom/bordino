"use client";

import { useState } from "react";

import Link from "next/link";
import { useRouter } from "next/navigation";

import Icon from "../../Icon";
import { LoadState, Notice } from "../../ui";
import CreatorShell, { GM } from "../CreatorShell";
import { createGame, useTemplateSample } from "../api";
import { LocalEnvelopes } from "./adapters";

import { gameErrorMessage } from "@/api/games/request";

/** «نمونه رو بازی کن» (2026-12-05): the template's sample, played as the recipient would — in this
 * browser, nothing created or saved. «برای خودمون بساز» makes the creator's own copy. */
export function TemplateSample({ templateKey }: { templateKey: string }) {
	const sample = useTemplateSample(templateKey);
	const router = useRouter();
	const [busy, setBusy] = useState(false);
	const [problem, setProblem] = useState<string | null>(null);
	const d = sample.data?.result?.definition;
	const make = async () => {
		setBusy(true);
		setProblem(null);
		try {
			const { game } = await createGame("personal", templateKey);
			router.replace(GM.game(game.id));
		} catch (e) {
			setProblem(gameErrorMessage(e));
			setBusy(false);
		}
	};
	return (
		<CreatorShell nav="create" title={d?.title ?? "نمونهٔ بازی"}>
			<LoadState loading={sample.isLoading} error={sample.error} onRetry={sample.refetch} />
			{d ? (
				<LocalEnvelopes
					definition={d}
					remix={null}
					banner={
						<div className="env-banner">
							<Icon name="eye" />
							<span>این یه نمونه‌ست؛ چیزی ساخته یا ذخیره نمی‌شه.</span>
							<button type="button" className="bd-action" disabled={busy} onClick={() => void make()}>
								<Icon name="pencil" /> برای خودمون بساز
							</button>
						</div>
					}
				/>
			) : null}
			{problem ? <Notice>{problem}</Notice> : null}
			<Link className="my-back" href={`${GM.create}?template=${encodeURIComponent(templateKey)}`}>
				<Icon name="arrow-left" /> برگشت به قالب‌ها
			</Link>
		</CreatorShell>
	);
}
