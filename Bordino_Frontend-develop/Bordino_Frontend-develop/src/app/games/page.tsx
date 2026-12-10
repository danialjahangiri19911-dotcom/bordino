import type { Metadata } from "next";

import { GamesIndex } from "@/bd/landing/GamePage";
import { LANDING_GAMES } from "@/bd/landing/games";

const URL = "https://lottery.bordino.co/games";
const TITLE = "بازی‌های بردینو | دور، پانتومیم، جاسوس، حکم، سودوکو و بیشتر";
const DESCRIPTION = "همهٔ بازی‌های بردینو با قوانین کامل: بازی‌های گروهی با یک گوشی، حکم، سودوکو، ۲۰۴۸، انفجار، مرغ فراری، فال حافظ و تاروت، معمای شهری و گیم مستر.";

export const metadata: Metadata = {
	title: TITLE,
	description: DESCRIPTION,
	alternates: { canonical: URL },
	openGraph: { type: "website", url: URL, siteName: "بردینو", locale: "fa_IR", title: TITLE, description: DESCRIPTION, images: [{ url: "https://lottery.bordino.co/bd/og-landing.jpg", width: 1200, height: 630 }] },
};

const JSON_LD = {
	"@context": "https://schema.org",
	"@type": "ItemList",
	name: "بازی‌های بردینو",
	itemListElement: LANDING_GAMES.map((g, i) => ({ "@type": "ListItem", position: i + 1, url: `${URL}/${g.id}`, name: g.name })),
};

export default function Page() {
	return (
		<>
			<script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(JSON_LD).replace(/</g, "\\u003c") }} />
			<GamesIndex />
		</>
	);
}
