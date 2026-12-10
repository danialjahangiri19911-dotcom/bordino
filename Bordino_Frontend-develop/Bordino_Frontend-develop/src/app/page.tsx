import type { Metadata } from "next";

import Landing from "@/bd/pages/Landing";
import { LANDING_GAMES } from "@/bd/landing/games";

const TITLE = "بردینو | بازی کن، سکه بگیر، در قرعه‌کشی شرکت کن";
const DESCRIPTION =
	"بازی‌های گروهی با یک گوشی (دور، پانتومیم، جاسوس)، حکم، سودوکو، ۲۰۴۸، فال حافظ و تاروت، معمای شهری و ساخت بازی تولد با گیم مستر. بازی کن، سکه جمع کن و در قرعه‌کشی شرکت کن.";
const URL = "https://lottery.bordino.co/";

// The landing page's own title, description and share card (2026-12-10: the page is drawn on the
// server, so search engines read its text; before, it was only a loading logo).
export const metadata: Metadata = {
	title: TITLE,
	description: DESCRIPTION,
	alternates: { canonical: URL },
	openGraph: {
		type: "website",
		url: URL,
		siteName: "بردینو",
		locale: "fa_IR",
		title: TITLE,
		description: DESCRIPTION,
		images: [{ url: "https://lottery.bordino.co/bd/og-landing.jpg", width: 1200, height: 630, alt: "بردینو" }],
	},
	twitter: { card: "summary_large_image", title: TITLE, description: DESCRIPTION, images: ["https://lottery.bordino.co/bd/og-landing.jpg"] },
};

/** What search engines read about the site and its games (schema.org). */
const JSON_LD = {
	"@context": "https://schema.org",
	"@type": "WebApplication",
	name: "بردینو",
	url: URL,
	inLanguage: "fa",
	applicationCategory: "GameApplication",
	operatingSystem: "Android, Web",
	description: DESCRIPTION,
	offers: { "@type": "Offer", price: "0", priceCurrency: "IRR" },
	hasPart: LANDING_GAMES.map((g) => ({ "@type": "Game", name: g.name, description: g.intro, url: `${URL}#${g.id}` })),
};

export default function Page() {
	return (
		<>
			<script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(JSON_LD).replace(/</g, "\\u003c") }} />
			<Landing />
		</>
	);
}
