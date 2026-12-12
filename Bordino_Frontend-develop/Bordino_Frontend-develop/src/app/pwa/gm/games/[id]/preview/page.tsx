import FullPreview from "@/bd/gm/builder/FullPreview";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
	const { id } = await params;
	return <FullPreview id={id} />;
}
