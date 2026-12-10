import type { MetadataRoute } from "next";

import { LANDING_GAMES } from "@/bd/landing/games";

/** The public pages search engines should list (2026-12-10). */
export default function sitemap(): MetadataRoute.Sitemap {
	return [
		{ url: "https://lottery.bordino.co/", changeFrequency: "weekly", priority: 1 },
		{ url: "https://lottery.bordino.co/games", changeFrequency: "weekly", priority: 0.9 },
		...LANDING_GAMES.map((g) => ({ url: `https://lottery.bordino.co/games/${g.id}`, changeFrequency: "monthly" as const, priority: 0.8 })),
		{ url: "https://lottery.bordino.co/pwa/rules", changeFrequency: "monthly", priority: 0.4 },
		{ url: "https://lottery.bordino.co/pwa/privacy", changeFrequency: "yearly", priority: 0.2 },
	];
}
