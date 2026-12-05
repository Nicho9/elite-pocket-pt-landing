import WebinarEditor from "../_components/WebinarEditor";

export default async function WebinarEditorPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <WebinarEditor key={id} id={id} />;
}
