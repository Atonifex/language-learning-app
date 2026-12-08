"use client";
/** Review session: due cards + today's new cards, mixed card types, interleaved. */
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button, Card } from "@/components/ui/primitives";
import { ReviewSessionView } from "@/components/cards/review-session";
import { TYPE_LABEL } from "@/components/cards/card-front";
import { CardType } from "@/lib/schemas";
import { buildAheadQueue, buildReviewQueue, buildTypeDrill } from "@/lib/srs/queue";

async function load(type?: CardType) {
  // ?type=tone etc.: a skill drill of one card type, chosen from the hub.
  if (type) return { items: await buildTypeDrill(type), ahead: false };
  const due = await buildReviewQueue({ limit: 60 });
  if (due.length) return { items: due, ahead: false };
  return { items: await buildAheadQueue(20), ahead: true };
}

export default function ReviewPage() {
  // useSearchParams needs a Suspense boundary for static rendering.
  return <Suspense fallback={<p className="text-base text-ink-soft">Loading…</p>}><Review /></Suspense>;
}

function Review() {
  const parsed = CardType.safeParse(useSearchParams().get("type"));
  const type = parsed.success ? parsed.data : undefined;
  // gcTime 0: a new visit always builds a fresh queue from the current due state.
  const { data, isLoading } = useQuery({ queryKey: ["review-queue", type], queryFn: () => load(type), staleTime: Infinity, gcTime: 0 });
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-extrabold">{type ? `${TYPE_LABEL[type]} drill` : "Review"}</h1>
        <Link href="/cards" className="-mr-2 inline-flex min-h-11 min-w-11 items-center justify-center px-2 text-base font-semibold text-accent-ink">Done</Link>
      </div>
      {isLoading && <p className="text-base text-ink-soft">Building your queue…</p>}
      {data && data.items.length === 0 && (
        <Card className="space-y-3 text-center">
          <p className="text-lg">Nothing to review yet.</p>
          <Link href="/cards"><Button className="w-full">Add cards</Button></Link>
        </Card>
      )}
      {data && data.ahead && data.items.length > 0 && <p className="rounded-2xl bg-accent-tint p-3 text-base text-accent-ink">All caught up. These are the cards due next: practising ahead is fine.</p>}
      {data && data.items.length > 0 && <ReviewSessionView items={data.items} />}
    </div>
  );
}
