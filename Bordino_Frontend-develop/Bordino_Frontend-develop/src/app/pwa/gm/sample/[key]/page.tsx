import { TemplateSample } from "@/bd/gm/envelopes/Sample";

export default async function Page({ params }: { params: Promise<{ key: string }> }) {
	const { key } = await params;
	return <TemplateSample templateKey={key} />;
}
