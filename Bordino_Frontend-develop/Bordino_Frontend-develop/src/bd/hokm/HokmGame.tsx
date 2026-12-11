"use client";

import { type CSSProperties, useCallback, useEffect, useRef, useState } from "react";

import { useRouter } from "next/navigation";

import { useBdStyle, useResolvedScheme } from "../appearance";
import { askLeave, useBackHandler, useBrowserBackGuard } from "../back";
import { useEntryFee } from "../entryFee";
import GameSettings, { GameSettingsButton } from "../GameSettings";
import { GameBar } from "../autoHide";
import Icon from "../Icon";
import { R, useProfileSync, useRequireLogin } from "../ui";
import "./hokm-app.css";
import { playerKey } from "./save";

import useAuthStore, { tokenUser } from "@/libs/stores/authStore";

/**
 * «حکم» (the owner, 2026-12-04): the supplied browser game (public/bd/hokm, plain scripts, no service
 * of its own: you against three computer players, all in this browser) shown in a same-origin frame. A new
 * match costs the entry fee (2026-12-05: 20 coins, the server's price for «hokm»); continuing one is free.
 *
 * Since 2026-12-05 (round 2) the app draws the game's header itself, the same header every other game
 * has (title; sound · settings · help · exit; the shared «Game headers» look in app.css and the shared
 * settings dialog), and the game hides its own top bar (?shell=app) except the score line. The game
 * follows the app's look and light/dark, live (window.HokmApp.look), so it has no look picker of its
 * own any more. Your seat shows your profile picture and name (HokmApp.me); the computer players have
 * the app's own avatars. The address also carries this account (a short hash of the signed-in user), so
 * each account keeps its own saved match; it stays the same for a player, so a match resumes.
 * Back closes the settings or the game's open sheet, then leaves the table for its lobby, then asks to leave.
 */
const THEME = { neu: "soft", brutal: "adventure", neon: "neon" } as const;
/** The game's files are cached a day on phones (/bd/*): a new version gets a new address, here and in
 * public/bd/hokm/index.html (its ?v= on style.css and the scripts). Change both on every game update. */
const VERSION = "2026-12-11a";
const TARGETS = [3, 5, 7] as const;
const fa = (n: number) => String(n).replace(/\d/g, (d) => "۰۱۲۳۴۵۶۷۸۹"[Number(d)]);

const LEAVE = {
	title: "از حکم خارج می‌شوی؟",
	text: "مسابقه ذخیره می‌شود؛ هر وقت برگردی از همین‌جا ادامه می‌دهی.",
	yes: "خروج",
	no: "ادامهٔ بازی",
};

/** What the game page offers the app (public/bd/hokm/ui.js, window.HokmApp). */
interface HokmBridge {
	look(theme: string, mode: string): { bg: string; ink: string; line: string };
	sound(on?: boolean): boolean;
	/** The length of the next new match (3, 5 or 7); a match being played keeps its own. */
	target(n?: number): number;
	me(info: { name?: string; photo?: string }): void;
	help(): void;
	home(): void;
	info(): { atTable: boolean; sound: boolean; target: number; phase: string | null };
	/** Set by the app: called when the table opens or closes, or a match ends. */
	onChange?: () => void;
	/** Set by the app: asked before every NEW match (never a continued one); true once it is paid for. */
	beforeNewMatch?: (target: number) => Promise<boolean>;
	/** The entry fee to show (0: free). */
	fee(n: number): void;
}

/** What the app adds inside the game's page once it has loaded (same origin). */
function dress(doc: Document) {
	if (doc.getElementById("bd-hokm-dress")) return;
	const style = doc.createElement("style");
	style.id = "bd-hokm-dress";
	// The table's off-screen parts (side players' hands, deal flights, the left player's card arriving
	// from the edge) made the page wider than the phone, so the screen slid while they moved (the
	// owner, 2026-12-04). Clip at the page edge: the page stays fixed, the cards still fly in.
	style.textContent = "html,body{overflow-x:clip;overscroll-behavior-x:none}@supports not (overflow:clip){html,body{overflow-x:hidden}}";
	doc.head.appendChild(style);
}

export default function HokmGame() {
	const allowed = useRequireLogin();
	const style = useBdStyle();
	const scheme = useResolvedScheme();
	const dark = scheme === "dark" || style === "neon";
	const token = useAuthStore((s) => s.accessToken);
	const { profile } = useProfileSync();
	const { push } = useRouter();
	const frame = useRef<HTMLIFrameElement>(null);
	const [loaded, setLoaded] = useState(false);
	const [colors, setColors] = useState<{ bg: string; ink: string; line: string } | null>(null);
	const [sound, setSound] = useState(true);
	const [showSettings, setShowSettings] = useState(false);
	const [info, setInfo] = useState<ReturnType<HokmBridge["info"]> | null>(null);
	const [nextTarget, setNextTarget] = useState(7);
	// The address is fixed once (after the first client render): changing it would reload the game.
	const [src, setSrc] = useState<string | null>(null);
	const player = playerKey(tokenUser(token));
	useEffect(() => {
		if (!allowed || !player || src) return;
		const q = new URLSearchParams({ theme: THEME[style] ?? "soft", mode: scheme, player, shell: "app", v: VERSION });
		setSrc(`/bd/hokm/index.html?${q}`);
	}, [allowed, player, style, scheme, src]);

	const bridge = useCallback((): HokmBridge | null => {
		const w = frame.current?.contentWindow as (Window & { HokmApp?: HokmBridge }) | null | undefined;
		return w?.HokmApp ?? null;
	}, []);

	// The app's look and light/dark, now and whenever they change; the header takes the game's colours.
	useEffect(() => {
		if (!loaded) return;
		const c = bridge()?.look(THEME[style] ?? "soft", scheme);
		if (c) setColors(c);
	}, [loaded, style, scheme, bridge]);
	// You at the table: your profile picture (an uploaded photo, else your chosen avatar) and your name
	// («شما» until you have chosen one, never a made-up name on your own seat).
	// (Until the profile arrives, or if it cannot be read: «شما» with an app avatar.)
	useEffect(() => {
		if (!loaded) return;
		bridge()?.me({ name: profile?.username || "شما", photo: profile?.image_url ?? "" });
	}, [loaded, profile, bridge]);

	// The entry fee (2026-12-05): every new match costs the server's price for «hokm» (20 coins,
	// editable in «بردینو ادمین»), charged once before the match starts; not enough coins → «خرید سکه»
	// (back to this game after buying). Continuing a match is free.
	const entry = useEntryFee("hokm", push);
	const entryRef = useRef(entry);
	entryRef.current = entry;
	useEffect(() => {
		if (loaded) bridge()?.fee(entry.fee ?? 0);
	}, [loaded, entry.fee, bridge]);
	const leave = () => askLeave(LEAVE, () => push(R.games));
	// The header's back arrow (the owner, 2026-12-05): at the table it goes back to the game's first page
	// (the match is kept and goes on); on that page it leaves the game, asking first.
	const arrow = () => {
		if (bridge()?.info().atTable) bridge()?.home();
		else leave();
	};
	const back = () => {
		if (showSettings) {
			setShowSettings(false);
			return;
		}
		const sheet = frame.current?.contentDocument?.getElementById("sheet") as HTMLDialogElement | null | undefined;
		if (sheet?.open) {
			sheet.close();
			return;
		}
		if (bridge()?.info().atTable) {
			bridge()?.home();
			return;
		}
		leave();
	};
	useBackHandler(true, back);
	useBrowserBackGuard(!!src, back);

	const setSoundOn = (on: boolean) => setSound(bridge()?.sound(on) ?? on);
	const openSettings = () => {
		setInfo(bridge()?.info() ?? null);
		setNextTarget(bridge()?.target() ?? 7);
		setShowSettings((v) => !v);
	};

	if (!allowed) return null;
	const playing = !!info?.atTable && info.phase !== "finished";
	const vars = colors ? ({ "--hk-bg": colors.bg, "--hk-ink": colors.ink, "--hk-line": colors.line } as CSSProperties) : undefined;
	return (
		<div className={`hokm-page hk-${style}${dark ? " hk-dark" : ""}`} style={vars}>
			{/* The header steps aside like Sudoku's (shared GameBar: a tap on the handle brings it back for a
			    few seconds), on the first page too (the owner, 2026-12-11: that page fills the screen); it
			    stays only on a finished match's result, where «بازی دوباره» and the way out are. */}
			<GameBar playing={loaded && !(info?.atTable && info.phase === "finished")}>
				<header className="hk-header">
					<div className="hk-brand">
						<h2>حکم</h2>
					</div>
					<div className="hk-tools">
						<button
							type="button"
							className="hk-icon"
							data-act="sound"
							aria-label={sound ? "قطع صدای کارت‌ها" : "پخش صدای کارت‌ها"}
							aria-pressed={sound}
							onClick={() => setSoundOn(!sound)}
						>
							<Icon name={sound ? "volume-2" : "volume-x"} />
						</button>
						<GameSettingsButton className="hk-icon" open={showSettings} onClick={openSettings} />
						<button type="button" className="hk-icon" data-act="help" aria-label="راهنمای بازی" onClick={() => bridge()?.help()}>
							<Icon name="circle-help" />
						</button>
						<button type="button" className="hk-icon" data-act="exit" aria-label={info?.atTable ? "بازگشت به صفحهٔ شروع حکم" : "خروج از بازی"} onClick={arrow}>
							<Icon name="arrow-left" />
						</button>
					</div>
				</header>
			</GameBar>
			{src ? (
				<iframe
					ref={frame}
					className="hokm-frame"
					title="حکم"
					src={src}
					onLoad={() => {
						const doc = frame.current?.contentDocument;
						if (doc) dress(doc);
						// A touch on the table puts the header away (GameBar listens on this page; the game's
						// touches stay inside its frame, so they are passed on as a press here).
						doc?.addEventListener("pointerdown", () => window.dispatchEvent(new MouseEvent("mousedown")), { passive: true });
						const game = bridge();
						if (game) {
							game.onChange = () => setInfo(bridge()?.info() ?? null);
							game.beforeNewMatch = () => entryRef.current.start(() => undefined);
							setInfo(game.info());
						}
						setSound(game?.sound() ?? true);
						setLoaded(true);
					}}
				/>
			) : null}
			<GameSettings
				open={showSettings}
				onClose={() => setShowSettings(false)}
				game="حکم"
				look={style}
				dark={dark}
				rows={[
					{ kind: "toggle", id: "sound", label: "صدای کارت‌ها", on: sound, onChange: setSoundOn },
					{
						kind: "choice",
						id: "target",
						label: "طول بازی",
						hint: playing ? `بازی فعلی ${fa(info?.target ?? 7)} امتیازی است؛ این انتخاب برای بازی بعدی است.` : "اولین تیمی که به این امتیاز برسد برنده است.",
						value: String(nextTarget),
						options: TARGETS.map((n) => ({ value: String(n), label: `${fa(n)} امتیاز` })),
						onChange: (v) => setNextTarget(bridge()?.target(Number(v)) ?? Number(v)),
					},
					{
						kind: "action",
						id: "lobby",
						label: "صفحهٔ شروع حکم",
						hint: "مسابقه ذخیره می‌شود و بعداً از همین‌جا ادامه می‌دهی.",
						button: "برو",
						disabled: !info?.atTable,
						onClick: () => {
							bridge()?.home();
							setShowSettings(false);
						},
					},
				]}
			/>
		</div>
	);
}
