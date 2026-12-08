/**
 * /arcade (spec 6.5): every mini-game without a story. Config pools are built on the
 * server from audited content (server/story/arcade.ts) and handed to the client grid.
 */
import { Arcade } from "@/components/games/arcade";
import { arcadePools } from "@/server/story/arcade";

export const metadata = { title: "Arcade · Primer" };
export const revalidate = 3600;

export default async function ArcadePage() {
  const pools = await arcadePools();
  return <Arcade pools={pools} />;
}
