import { User360Page } from "@/ops/pages/People";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
	const { id } = await params;
	return <User360Page id={id} />;
}
