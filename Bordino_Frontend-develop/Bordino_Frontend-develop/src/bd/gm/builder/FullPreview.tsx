"use client";

import { useEffect, useRef } from "react";

import Link from "next/link";

import Icon from "../../Icon";
import { LoadState } from "../../ui";
import CreatorShell, { GM } from "../CreatorShell";
import { useGame } from "../api";
import LocalPlay from "./LocalPlay";

/**
 * «ببین دوستت چه می‌بیند» (2026-12-12, after joygram.io): right after «برای کیه؟», the game written
 * for that person, full screen and playable exactly as they will meet it (in this browser: nothing is
 * recorded or sent). Two ways on, always in reach and again at the end: change something (the editor)
 * or get it ready to send.
 */
export default function FullPreview({ id }: { id: string }) {
	const game = useGame(id);
	const g = game.data?.result?.game;
	const d = g?.draft;
	const top = useRef<HTMLHeadingElement>(null);
	useEffect(() => {
		if (d) top.current?.focus();
	}, [d]);
	const edit = `${GM.game(id)}?step=personalize`;
	const send = `${GM.game(id)}?step=share`;
	return (
		<CreatorShell nav="create" title="ببین دوستت چه می‌بیند" bare>
			<div className="gmq-full">
				<header className="gmq-full-bar">
					<Link className="gmq-full-x" href={edit} aria-label="بستن پیش‌نمایش و رفتن به ویرایش">
						<Icon name="x" />
					</Link>
					<h1 ref={top} tabIndex={-1}>
						ببین دوستت چه می‌بیند
						<small>نمایشی؛ چیزی ثبت یا فرستاده نمی‌شه</small>
					</h1>
					<Link className="bd-action gmq-full-send" href={send}>
						بفرست <Icon name="arrow-left" />
					</Link>
				</header>
				<div className="gmq-full-body">
					<LoadState loading={game.isLoading} error={game.error} onRetry={game.refetch} />
					{d ? (
						<LocalPlay
							definition={d}
							answerLabel="جوابی که گذاشتی"
							endText="همینه! می‌خوای چیزی رو عوض کنی یا بفرستیش؟"
							endAction={
								<div className="gmq-full-end">
									<Link className="bd-secondary" href={edit}>
										<Icon name="pencil" /> یه چیزی رو عوض کن
									</Link>
									<Link className="bd-action" href={send}>
										<Icon name="share-2" /> بفرست
									</Link>
								</div>
							}
						/>
					) : null}
				</div>
			</div>
		</CreatorShell>
	);
}
