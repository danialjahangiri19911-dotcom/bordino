"use client";

import { useEffect, useRef, useState } from "react";

import { useRouter } from "next/navigation";

import { useBdStyle, useResolvedScheme } from "../appearance";
import { askLeave, useBackHandler, useBrowserBackGuard } from "../back";
import { R, useRequireLogin } from "../ui";
import "./hokm-app.css";

import useAuthStore, { tokenUser } from "@/libs/stores/authStore";

/**
 * «حکم» (the owner, 2026-12-04): the supplied browser game (public/bd/hokm, plain scripts, no service
 * and no wallet) shown full screen in a same-origin frame. The app hands it, in its address:
 * - the look (اسمورفی → soft, ماجراجویانه → adventure, نئونی → neon) and light/dark; the game's own
 *   «ظاهر بازی» still offers all four, «کلاسیک» included;
 * - this account (a short hash of the signed-in user), so each account keeps its own saved match.
 * The frame's address stays the same for a player, so a match resumes after closing the app.
 * Back closes the game's open sheet, then leaves the table for its lobby, then asks to leave; the
 * game's top bar gets the app's exit arrow, and loses the «بردینو» prefix (as every game, 2026-12-04).
 */
const THEME = { neu: "soft", brutal: "adventure", neon: "neon" } as const;
/** The game's files are cached a day on phones (/bd/*): a new version gets a new address, here and in
 * public/bd/hokm/index.html (its ?v= on style.css and the scripts). Change both on every game update. */
const VERSION = "2026-12-05a";

const LEAVE = {
	title: "از حکم خارج می‌شوی؟",
	text: "مسابقه ذخیره می‌شود؛ هر وقت برگردی از همین‌جا ادامه می‌دهی.",
	yes: "خروج",
	no: "ادامهٔ بازی",
};

/** A short, stable name for the account (FNV-1a, base 36): the game only needs to tell accounts apart. */
function playerKey(id: unknown): string {
	const text = String(id ?? "");
	if (!text) return "";
	let h = 0x811c9dc5;
	for (let i = 0; i < text.length; i++) {
		h ^= text.charCodeAt(i);
		h = Math.imul(h, 0x01000193) >>> 0;
	}
	return h.toString(36);
}

/** What the app adds inside the game's page once it has loaded (same origin, so styles and a button). */
function dress(doc: Document, onExit: () => void) {
	if (!doc.getElementById("bd-hokm-dress")) {
		const style = doc.createElement("style");
		style.id = "bd-hokm-dress";
		// The table's off-screen parts (side players' hands, deal flights, the left player's card arriving
		// from the edge) made the page wider than the phone, so the screen slid while they moved (the
		// owner, 2026-12-04). Clip at the page edge: the page stays fixed, the cards still fly in.
		style.textContent =
			".brand strong,.brand-rule{display:none}#bd-exit svg{transform:none}" +
			"html,body{overflow-x:clip;overscroll-behavior-x:none}@supports not (overflow:clip){html,body{overflow-x:hidden}}";
		doc.head.appendChild(style);
	}
	const tools = doc.querySelector(".topbar .tools");
	if (tools && !doc.getElementById("bd-exit")) {
		const b = doc.createElement("button");
		b.id = "bd-exit";
		b.type = "button";
		b.className = "tool";
		b.setAttribute("aria-label", "خروج از بازی");
		b.innerHTML = '<svg aria-hidden="true"><use href="#i-arrow"/></svg><span>خروج</span>';
		b.addEventListener("click", onExit);
		tools.appendChild(b);
	}
}

export default function HokmGame() {
	const allowed = useRequireLogin();
	const style = useBdStyle();
	const scheme = useResolvedScheme();
	const token = useAuthStore((s) => s.accessToken);
	const { push } = useRouter();
	const frame = useRef<HTMLIFrameElement>(null);
	// The address is fixed once (after the first client render): changing it would reload the game.
	const [src, setSrc] = useState<string | null>(null);
	const player = playerKey(tokenUser(token));
	useEffect(() => {
		if (!allowed || !player || src) return;
		const q = new URLSearchParams({ theme: THEME[style] ?? "soft", mode: scheme, player, v: VERSION });
		setSrc(`/bd/hokm/index.html?${q}`);
	}, [allowed, player, style, scheme, src]);

	const leave = () => askLeave(LEAVE, () => push(R.games));
	const leaveRef = useRef(leave);
	leaveRef.current = leave;

	const back = () => {
		const doc = frame.current?.contentDocument;
		const sheet = doc?.getElementById("sheet") as HTMLDialogElement | null;
		if (sheet?.open) {
			sheet.close();
			return;
		}
		const table = doc?.getElementById("game");
		const home = doc?.getElementById("home");
		if (table && !table.hidden && home) {
			home.click();
			return;
		}
		leave();
	};
	useBackHandler(true, back);
	useBrowserBackGuard(!!src, back);

	if (!allowed) return null;
	return (
		<div className="hokm-page">
			{src ? (
				<iframe
					ref={frame}
					className="hokm-frame"
					title="حکم"
					src={src}
					onLoad={() => {
						const doc = frame.current?.contentDocument;
						if (doc) dress(doc, () => leaveRef.current());
					}}
				/>
			) : null}
		</div>
	);
}
