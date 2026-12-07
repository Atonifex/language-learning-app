"use client";
/**
 * Remix (spec 6.4 Agency): Ivan writes a premise in one sentence (English or Chinese)
 * and gets a 3-chapter story at his level, with a live scene, validated against his
 * known words on the server. The story is server-signed and stored only on this device.
 */
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { z } from "zod";
import { postJson } from "@/lib/client/api";
import { Button, Card, Chip } from "@/components/ui/primitives";
import { knownList, learnerBrief } from "@/lib/story/client";
import { saveRemix } from "@/lib/story/run-store";
import type { PlayableStory } from "@/lib/story/types";
import { useUi } from "@/lib/store/ui";

const Res = z.object({ story: z.any(), attempts: z.number().optional(), mock: z.boolean().optional() });
const IDEAS = [
  "My band gets invited to play a wedding in Chengdu, but the groom's father hates rock music.",
  "I get lost in Beijing's hutongs at night and a retired teacher helps me find my hotel.",
  "Xiaoyu's cousin wants me to help him open a bar in Shanghai.",
];

export function RemixForm() {
  const router = useRouter();
  const toast = useUi((s) => s.toast);
  const [premise, setPremise] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const go = async () => {
    setBusy(true); setError(null);
    try {
      const [learner, known] = await Promise.all([learnerBrief().catch(() => undefined), knownList()]);
      const r = await postJson("/api/story/remix", { premise: premise.trim(), learner, known }, Res);
      const story = r.story as PlayableStory;
      await saveRemix(story);
      toast(r.mock ? "Practice remix ready (offline writer)" : "Your story is ready", "good");
      router.push(`/story/${story.slug}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't write the story. Try again.");
      setBusy(false);
    }
  };
  return (
    <div className="space-y-4">
      <Link href="/story" className="inline-flex min-h-11 items-center text-base font-semibold text-accent-ink">← Stories</Link>
      <h1 className="text-2xl font-extrabold">Remix a story</h1>
      <p className="text-base">One sentence of premise. You get three short chapters at your level, with a live scene, written around words you know.</p>
      <Card className="space-y-3 p-4">
        <label htmlFor="premise" className="text-base font-bold">Your premise</label>
        <textarea id="premise" value={premise} onChange={(e) => setPremise(e.target.value.slice(0, 400))} rows={4} placeholder="e.g. My band gets stuck in a small town before a big gig…"
          className="w-full rounded-2xl border border-line bg-paper px-4 py-3 text-lg focus:border-accent focus:outline-none" />
        <div className="flex flex-wrap gap-1.5">{IDEAS.map((i) => <button key={i} type="button" onClick={() => setPremise(i)} className="min-h-11"><Chip tone="neutral">{i.slice(0, 42)}…</Chip></button>)}</div>
        {error && <p className="text-base text-bad">{error}</p>}
        <Button className="w-full" size="lg" disabled={busy || premise.trim().length < 8} onClick={() => void go()} data-testid="remix-go">{busy ? "Writing your story… (about 30 s)" : "Write my story ✍️"}</Button>
      </Card>
    </div>
  );
}
