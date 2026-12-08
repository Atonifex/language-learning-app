/** /story/side/<id>: one side quest live scene with its Upgrade Report. */
import { SideQuestPlayer } from "@/components/story/side-quest";

export default async function SideQuestPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <SideQuestPlayer id={decodeURIComponent(id)} />;
}
