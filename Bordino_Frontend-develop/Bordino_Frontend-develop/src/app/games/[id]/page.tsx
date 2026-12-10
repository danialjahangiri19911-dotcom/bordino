import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { GamePage } from "@/bd/landing/GamePage";
import { LANDING_GAMES } from "@/bd/landing/games";
import { GAME_RULES } from "@/bd/landing/rules";

const BASE = "https://lottery.bordino.co";

/** One page per game, built ahead (the 12 games of src/bd/landing/games.ts); any other id is a 404. */
export const dynamicParams = false;
export function generateStaticParams() {
	return LANDING_GAMES.map((g) => ({ id: g.id }));
}

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
	const { id } = await params;
	const game = LANDING_GAMES.find((g) => g.id === id);
	if (!game) return {};
	const title = `${game.name} | قوانین و شروع بازی در بردینو`;
	const url = `${BASE}/games/${game.id}`;
	const image = `${BASE}/bd/landing/shots/neu/${game.shot}.webp`;
	return {
		title,
		description: game.intro,
		alternates: { canonical: url },
		openGraph: { type: "website", url, siteName: "بردینو", locale: "fa_IR", title, description: game.intro, images: [{ url: image, width: 405, height: 720, alt: game.name }] },
		twitter: { card: "summary", title, description: game.intro, images: [image] },
	};
}

export default async function Page({ params }: Props) {
	const { id } = await params;
	const game = LANDING_GAMES.find((g) => g.id === id);
	if (!game) notFound();
	const jsonLd = {
		"@context": "https://schema.org",
		"@type": "Game",
		name: game.name,
		url: `${BASE}/games/${game.id}`,
		inLanguage: "fa",
		description: game.intro,
		image: `${BASE}/bd/landing/shots/neu/${game.shot}.webp`,
		gameTip: (GAME_RULES[game.id] ?? []).map((b) => `${b.title}: ${b.paragraphs.join(" ")}`),
		isPartOf: { "@type": "WebApplication", name: "بردینو", url: `${BASE}/` },
	};
	return (
		<>
			<script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
			<GamePage id={game.id} />
		</>
	);
}
