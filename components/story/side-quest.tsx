"use client";
/**
 * A side quest (spec 6.4): a 2-4 minute standalone live scene from the side-quest
 * deck, with the Upgrade Report right after it (no chapter to wait for).
 */
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { getProfile } from "@/lib/local/profile";
import { Card } from "@/components/ui/primitives";
import { LiveScene } from "@/components/realtime/live-scene";
import { DIALS } from "@/lib/story/difficulty";
import { fetchLibrary } from "@/lib/story/client";
import { getDial } from "@/lib/story/run-store";
import type { DialLevel, SideQuest } from "@/lib/story/types";

export function SideQuestPlayer({ id }: { id: string }) {
  const [quest, setQuest] = useState<SideQuest | null | undefined>(undefined);
  const [names, setNames] = useState({ partnerName: "小雨", learnerName: "Ivan" });
  const [dial, setDial] = useState<DialLevel>("B1+");
  const [done, setDone] = useState(false);
  useEffect(() => {
    void fetchLibrary("zh").then((l) => setQuest(l.sideQuests.find((q) => q.id === id) ?? null)).catch(() => setQuest(null));
    void getProfile().then((p) => setNames({ partnerName: p.partnerName || "小雨", learnerName: p.displayName || "Ivan" })).catch(() => undefined);
    void getDial("side-quests", "B1+").then(setDial);
  }, [id]);
  const ref = useMemo(() => ({ kind: "side_quest" as const, id }), [id]);
  if (quest === undefined) return <div className="h-40 animate-pulse rounded-3xl bg-line" aria-busy="true" />;
  if (quest === null) return <Card className="p-4"><p className="text-base">That side quest doesn&apos;t exist.</p><Link href="/story" className="font-semibold text-accent-ink">← Stories</Link></Card>;
  return (
    <div className="space-y-3">
      <Link href="/story" className="inline-flex min-h-11 items-center text-base font-semibold text-accent-ink">← Stories</Link>
      <h1 className="text-2xl font-extrabold"><span className="zh">{quest.title.zh}</span></h1>
      <p className="text-base">{quest.title.en} · {quest.minutes} min. {quest.setup_en}</p>
      {!done ? (
        <LiveScene sceneRef={ref} dial={DIALS[dial]} names={names} title={quest.goal.en} showReport onDone={() => setDone(true)} />
      ) : (
        <Card className="space-y-2 p-4 text-center">
          <p className="text-lg font-bold">Side quest done.</p>
          <Link href="/story" className="grid min-h-12 place-items-center rounded-2xl bg-accent font-bold text-white">Back to stories</Link>
        </Card>
      )}
    </div>
  );
}
