import CardOpen from "@/bd/gm/cards/CardOpen";

export default async function Page({ params }: { params: Promise<{ token: string }> }) {
	const { token } = await params;
	return <CardOpen token={token} />;
}
