/** /talk/<slug:characterId>: one Free Talk session with a companion. */
import { TalkSession } from "@/components/realtime/free-talk";

export default async function TalkSessionPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <TalkSession id={decodeURIComponent(id)} />;
}
