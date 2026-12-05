import { notFound } from "next/navigation";
import VipClientWorkspace from "../../VipClientWorkspace";

export default async function ClientProgrammingPage({ params }: { params: Promise<{ userId: string; section?: string[] }> }) {
  const { userId, section = [] } = await params;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(userId)
    || section.length > 1 || (section.length === 1 && !["training", "nutrition"].includes(section[0]))) notFound();
  return <VipClientWorkspace key={userId} userId={userId} section={section[0] || "training"} />;
}
