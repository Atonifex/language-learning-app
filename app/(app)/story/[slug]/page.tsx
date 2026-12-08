/** Story player route: /story/<slug> (built-in, legacy Spanish, remix-… and lifehook-… stories). */
import { StoryPlayer } from "@/components/story/story-player";

export default async function StoryPlayPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return <StoryPlayer slug={decodeURIComponent(slug)} />;
}
