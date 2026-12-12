import CardStudio from "@/bd/gm/cards/CardStudio";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
	const { id } = await params;
	return <CardStudio id={id} />;
}
