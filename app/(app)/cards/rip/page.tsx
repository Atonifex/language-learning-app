"use client";
/** Rip Through: fast swipe review of the quick card types. Works offline from IndexedDB. */
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Button, Card } from "@/components/ui/primitives";
import { RipThrough } from "@/components/cards/rip-through";
import { buildAheadQueue, buildReviewQueue, RIP_TYPES } from "@/lib/srs/queue";

async function load() {
  const due = await buildReviewQueue({ limit: 50, types: RIP_TYPES });
  return due.length ? due : buildAheadQueue(30, RIP_TYPES);
}

export default function RipPage() {
  const { data, isLoading } = useQuery({ queryKey: ["rip-queue"], queryFn: load, staleTime: Infinity, gcTime: 0 });
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-extrabold">⚡ Rip Through</h1>
        <Link href="/cards" className="-mr-2 inline-flex min-h-11 min-w-11 items-center justify-center px-2 text-base font-semibold text-accent-ink">Stop</Link>
      </div>
      {isLoading && <p className="text-base text-ink-soft">Shuffling…</p>}
      {data && data.length === 0 && (
        <Card className="space-y-3 text-center">
          <p className="text-lg">No cards to rip through yet.</p>
          <Link href="/cards"><Button className="w-full">Add cards</Button></Link>
        </Card>
      )}
      {data && data.length > 0 && <RipThrough items={data} />}
    </div>
  );
}
