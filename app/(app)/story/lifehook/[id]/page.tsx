/**
 * /story/lifehook/<id>: plays a Life Hook rehearsal chapter (spec 6.11). M7's Life
 * Hooks screen links here; the chapter lives only on this device, in db().lifeHooks.
 */
import { LifeHookPlayer } from "./lifehook-player";

export const metadata = { title: "Life Hook rehearsal · Primer" };

export default async function LifeHookPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <LifeHookPlayer id={decodeURIComponent(id)} />;
}
