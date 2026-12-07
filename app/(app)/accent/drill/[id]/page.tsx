/**
 * /accent/drill/[id]?items=1,4,7  One accent drill set. `items` (from the Daily 15
 * micro-drill picker) limits the run to a few items. Server shell; the interactive
 * runner is a client component.
 */
import { notFound } from "next/navigation";
import { DrillRunner } from "@/components/accent/drill-runner";
import { DRILLS, getDrill } from "@/lib/accent/drills";

export function generateStaticParams() {
  return DRILLS.map((d) => ({ id: d.id }));
}

export default async function DrillPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ items?: string }> }) {
  const { id } = await params;
  const { items } = await searchParams;
  if (!getDrill(id)) notFound();
  const only = (items ?? "").split(",").filter((s) => s.trim() !== "").map(Number).filter((n) => Number.isInteger(n) && n >= 0);
  return <DrillRunner id={id} only={only.length ? only : undefined} />;
}
