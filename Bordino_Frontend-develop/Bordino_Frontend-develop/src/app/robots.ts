import type { MetadataRoute } from "next";

/** Search engines (2026-12-10): the landing page and the public rules/privacy pages; the signed-in app,
 * the admin, the studio and the API are not for search results. */
export default function robots(): MetadataRoute.Robots {
	return {
		rules: [
			{
				userAgent: "*",
				allow: ["/", "/pwa/rules", "/pwa/privacy"],
				disallow: ["/pwa/", "/ops", "/api/", "/studio", "/venue", "/monitoring"],
			},
		],
		sitemap: "https://lottery.bordino.co/sitemap.xml",
		host: "https://lottery.bordino.co",
	};
}
