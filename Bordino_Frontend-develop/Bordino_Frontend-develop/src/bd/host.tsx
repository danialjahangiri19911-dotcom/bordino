"use client";

/**
 * Host sessions (2026-11-30 pricing): Dowr and Pantomime are free; the host may unlock extra features
 * for the whole group for three hours on their own account. The server is the only source: it charges
 * once (idempotent request id, kept across retries), says whether a session is on and when it ends
 * (its own clock). Nothing is charged by opening the offer or tapping a locked feature — only by
 * «فعال‌سازی برای کل جمع». Nothing renews by itself.
 */
import { styleClass, useBdStyle } from "./appearance";
import { useEffect, useMemo, useState } from "react";

import { useRouter } from "next/navigation";

import Icon from "./Icon";
import { useBackHandler } from "./back";
import { goBuyCoins } from "./entryFee";
import { fa } from "./format";

import { WALLET } from "@/api/urls";
import type { ResponseApiData } from "@/libs/http/interfaces";
import useQuery, { withAuth } from "@/libs/http/query";
import requester, { isRequestError } from "@/libs/http/requester";
import { withRequestId } from "@/libs/http/requestId";

export type HostGame = "dowr" | "pantomime";

interface HostState {
	game: HostGame;
	active: boolean;
	expires_at: string | null;
	price: number;
	hours: number;
	server_time: string;
	charged?: boolean;
	new_amount?: number;
}

/** What a session unlocks, and what stays free — only content that really exists in the game. */
export const HOST_OFFER: Record<HostGame, { name: string; label: (price: number, hours: number) => string; features: string[]; free: string }> = {
	dowr: {
		name: "دُور",
		label: (price, hours) => `موضوع دلخواه و حالت بمب · ${fa(price)} سکه برای ${fa(hours)} ساعت`,
		features: ["انتخاب و ترکیب موضوع‌های کارت", "تنظیم زمان هر کارت", "حالت بمب"],
		free: "بازی رایگان: تیم‌ها (۴ تا ۱۲ نفر)، کارت‌های عمومی، زمان استاندارد، نوبت و امتیاز.",
	},
	pantomime: {
		name: "پانتومیم",
		label: (price, hours) => `کارت‌های خودتان، اجرای معکوس و رکورد زمانی · ${fa(price)} سکه برای ${fa(hours)} ساعت`,
		features: ["کارت‌هایی که جمع خودش می‌نویسد", "اجرای معکوس: همه اجرا کنند، یک نفر حدس بزند", "رکورد زمانی: تیم در زمان نوبت تا می‌تواند کلمه حدس بزند"],
		free: "بازی رایگان: دو تیم یا بیشتر، کلمه‌های عمومی، یک اجراکننده و حدس تیم، زمان استاندارد و امتیاز.",
	},
};

/** «۱۸:۴۵» in the device's own time. */
export const clockText = (iso: string) => new Date(iso).toLocaleTimeString("fa-IR", { hour: "2-digit", minute: "2-digit" });

/** The game's session as the server has it (and the offer). `activeNow()` reads the server's end time
 * against the server's clock (the device's clock may be wrong). */
export function useHostSession(game: HostGame) {
	const query = useQuery<ResponseApiData<HostState>>({ url: WALLET.HOST_SESSION(game), headers: true });
	const state = query.data?.result;
	const offset = useMemo(() => (state?.server_time ? Date.parse(state.server_time) - Date.now() : 0), [state?.server_time]);
	const [, tick] = useState(0);
	// Re-read each minute and when the end passes (the badge goes; the next premium round asks again).
	useEffect(() => {
		if (!state?.active || !state.expires_at) return undefined;
		const left = Date.parse(state.expires_at) - (Date.now() + offset);
		const t = window.setTimeout(() => {
			tick((n) => n + 1);
			void query.refetch();
		}, Math.max(1000, Math.min(left + 500, 60_000)));
		return () => window.clearTimeout(t);
	}, [state?.active, state?.expires_at, offset, query]);
	const activeNow = () => !!state?.active && !!state.expires_at && Date.parse(state.expires_at) > Date.now() + offset;
	/** Buys (or finds) the session: charged once; the same id on a retry; nothing while one is on. */
	const purchase = async (): Promise<HostState> => {
		const data = await withRequestId(`host:${game}`, (requestId) =>
			withAuth((token) =>
				requester.post<{ result?: HostState } & Partial<HostState>>(WALLET.HOST_SESSION(game), { request_id: requestId }, { headers: { Authorization: `Bearer ${token}` }, timeout: 20000 }),
			),
		);
		await query.refetch();
		return (data.data?.result ?? data.data) as HostState;
	};
	/** A fresh answer from the server (before a premium game or round): true when a session is on. */
	const confirmActive = async () => {
		// (refetch gives the response still wrapped, as the other refetches here)
		const fresh = (await query.refetch()).data?.data?.result;
		return !!fresh?.active && !!fresh.expires_at && Date.parse(fresh.expires_at) > Date.parse(fresh.server_time);
	};
	return { state, loading: query.isLoading, activeNow, purchase, confirmActive };
}

/** The host's line on the setup screen: «فعال تا ساعت …» while on, else the offer's button. */
export function HostBar({ game, host, onOpen }: { game: HostGame; host: ReturnType<typeof useHostSession>; onOpen: () => void }) {
	const s = host.state;
	if (!s) return null;
	if (host.activeNow() && s.expires_at)
		return (
			<p className="bd-host-bar bd-host-on" role="status">
				<Icon name="sparkles" /> امکانات میزبان فعال تا ساعت <bdi>{clockText(s.expires_at)}</bdi>
			</p>
		);
	if (!s.price) return null;
	return (
		<button type="button" className="bd-host-bar bd-host-offer" onClick={onOpen}>
			<Icon name="sparkles" /> {HOST_OFFER[game].label(s.price, s.hours)}
		</button>
	);
}

/** The small «ویژهٔ میزبان» tag on a locked feature. */
export const HostLock = () => (
	<span className="bd-host-lock">
		<Icon name="lock-keyhole" /> ویژهٔ میزبان
	</span>
);

/**
 * Before paying: the game, what it unlocks, the total price and the duration; «فعال‌سازی برای کل جمع»
 * or «ادامه با بازی رایگان». `reason`: why it opened (a locked feature, or an expired session before
 * the next premium round).
 */
export function HostOfferSheet({
	game,
	host,
	reason,
	onActivated,
	onFree,
}: {
	game: HostGame;
	host: ReturnType<typeof useHostSession>;
	reason?: string;
	onActivated: () => void;
	onFree: () => void;
}) {
	const { push } = useRouter();
	const offer = HOST_OFFER[game];
	const s = host.state;
	const [busy, setBusy] = useState(false);
	const [problem, setProblem] = useState<{ text: string; coins?: boolean } | null>(null);
	const look = styleClass(useBdStyle());
	useBackHandler(!busy, onFree);
	const activate = async () => {
		setBusy(true);
		setProblem(null);
		try {
			await host.purchase();
			onActivated();
		} catch (e) {
			const status = isRequestError(e) ? e.response?.status : undefined;
			const body = isRequestError(e) ? (e.response?.data as { detail?: string; message?: string; errors?: { detail?: string } } | undefined) : undefined;
			const text = body?.detail || body?.errors?.detail || body?.message || "";
			if (status === 400 && /سکه/.test(text)) setProblem({ text: `سکهٔ کافی نداری؛ برای این جلسه ${fa(s?.price ?? 0)} سکه لازم است.`, coins: true });
			else if (status && status < 500) setProblem({ text: text || "فعال‌سازی انجام نشد." });
			else setProblem({ text: "اتصال برقرار نشد؛ دوباره بزن. دوبار حساب نمی‌شود." });
		} finally {
			setBusy(false);
		}
	};
	// (its own palette layer: the game pages are not inside the app's «bd-product» frame)
	return (
		<div className={`bd-product bd-sheet-layer ${look}`}>
		<div className="bd-sheet-backdrop" role="presentation" onClick={(e) => e.target === e.currentTarget && !busy && onFree()}>
			<div className="bd-sheet bd-host-sheet" role="dialog" aria-modal="true" aria-labelledby="host-title">
				<span className="bd-reward-coin" aria-hidden="true">
					<Icon name="sparkles" />
				</span>
				<p className="bd-reward-heading" id="host-title">
					امکانات میزبان {offer.name}
				</p>
				{reason ? <p className="bd-reward-text">{reason}</p> : null}
				<ul className="bd-host-features">
					{offer.features.map((f) => (
						<li key={f}>
							<Icon name="check" /> {f}
						</li>
					))}
				</ul>
				{s ? (
					<p className="bd-reward-fee">
						{fa(s.price)} سکه، یک‌بار، برای {fa(s.hours)} ساعت — برای کل جمع روی حساب تو؛ مهمان‌ها چیزی نمی‌پردازند. شروع از لحظهٔ فعال‌سازی؛ خودکار تمدید نمی‌شود.
					</p>
				) : null}
				<p className="bd-host-free">{offer.free}</p>
				{problem ? (
					<p className="bd-host-problem" role="alert">
						{problem.text}
					</p>
				) : null}
				<button type="button" className="bd-sheet-item bd-reward-main" disabled={busy || !s?.price} onClick={() => void activate()}>
					{busy ? <Icon name="loader-circle" className="bd-spin" /> : <Icon name="sparkles" />} فعال‌سازی برای کل جمع
				</button>
				{problem?.coins ? (
					<button type="button" className="bd-sheet-item" disabled={busy} onClick={() => goBuyCoins(push)}>
						<Icon name="coins" /> خرید سکه
					</button>
				) : null}
				<button type="button" className="bd-sheet-item bd-sheet-cancel" disabled={busy} onClick={onFree}>
					ادامه با بازی رایگان
				</button>
			</div>
		</div>
		</div>
	);
}
