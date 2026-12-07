"use client";
/**
 * Free Talk (spec 6.4): open conversation with a companion who remembers Ivan.
 * Companions unlock when he meets them in a story (or a story rewards them); Grandma
 * the storyteller is always there so Talk is never empty. Each companion owns a skill
 * track (banter, chengyu, business…) and their memory of him (facts, relationship)
 * grows after every talk.
 */
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { z } from "zod";
import { getJson } from "@/lib/client/api";
import { getProfile } from "@/lib/local/profile";
import { Card, Chip, SectionTitle } from "@/components/ui/primitives";
import { Avatar } from "@/components/story/avatar";
import { DIALS } from "@/lib/story/difficulty";
import { fillNames } from "@/lib/story/playable";
import { getDial, getRewards, listRuns } from "@/lib/story/run-store";
import { getMemory } from "@/lib/memory/store";
import type { CharacterMemory } from "@/lib/local/db";
import type { DialLevel } from "@/lib/story/types";
import { LiveScene } from "./live-scene";

export type Companion = { slug: string; storyTitle: { zh: string; en: string }; id: string; name: string; nameEn?: string; age: number; role: string; skill: string; emoji: string; firstChapterId: string | null; starter: boolean };
const Res = z.object({ companions: z.array(z.any()) });

async function loadCompanions(): Promise<{ list: Companion[]; unlocked: Set<string>; memories: Record<string, CharacterMemory> }> {
  const [{ companions }, runs, rewards] = await Promise.all([getJson("/api/story/companions", Res), listRuns(), getRewards()]);
  const list = companions as Companion[];
  const done = new Map(runs.map((r) => [r.storySlug, new Set([...r.completedChapters, r.chapterId])]));
  const unlocked = new Set<string>();
  for (const c of list) {
    const key = `${c.slug}:${c.id}`;
    const met = c.firstChapterId && done.get(c.slug)?.has(c.firstChapterId);
    if (c.starter || met || rewards.companions.some((x) => x.slug === c.slug && x.characterId === c.id)) unlocked.add(key);
  }
  const memories: Record<string, CharacterMemory> = {};
  await Promise.all(list.filter((c) => unlocked.has(`${c.slug}:${c.id}`)).map(async (c) => { memories[`${c.slug}:${c.id}`] = await getMemory(c.slug, c.id); }));
  return { list, unlocked, memories };
}

export function TalkHome() {
  const [data, setData] = useState<Awaited<ReturnType<typeof loadCompanions>> | null>(null);
  const [partner, setPartner] = useState("小雨");
  const [error, setError] = useState(false);
  useEffect(() => {
    void loadCompanions().then(setData).catch(() => setError(true));
    void getProfile().then((p) => setPartner(p.partnerName || "小雨")).catch(() => undefined);
  }, []);
  const fill = (s: string) => fillNames(s, { partnerName: partner });
  return (
    <div className="space-y-4" data-testid="talk-home">
      <Link href="/story" className="inline-flex min-h-11 items-center text-base font-semibold text-accent-ink">← Stories</Link>
      <h1 className="text-2xl font-extrabold">Free Talk</h1>
      <p className="text-base">Open conversation with people from your stories. They remember what you tell them.</p>
      {error && <Card className="p-4"><p className="text-base text-bad">Couldn&apos;t load companions.</p></Card>}
      {!data && !error && <div className="h-32 animate-pulse rounded-3xl bg-line" />}
      {data && (
        <>
          <SectionTitle>Your companions</SectionTitle>
          {data.list.filter((c) => data.unlocked.has(`${c.slug}:${c.id}`)).map((c) => {
            const m = data.memories[`${c.slug}:${c.id}`];
            return (
              <Link key={`${c.slug}:${c.id}`} href={`/talk/${encodeURIComponent(`${c.slug}:${c.id}`)}`} className="block" data-testid="companion">
                <Card className="flex items-center gap-3 p-3">
                  <Avatar id={c.id} name={fill(c.name)} emoji={c.emoji} size="lg" />
                  <div className="flex-1">
                    <div className="font-bold"><span className="zh">{fill(c.name)}</span>{c.nameEn ? ` · ${c.nameEn}` : ""}</div>
                    <div className="text-sm text-ink-soft">{c.skill} · from <span className="zh">{c.storyTitle.zh}</span></div>
                    {m && m.relationship.interactions > 0 && <div className="text-sm">❤️ {m.relationship.level} · remembers {m.facts.length} thing{m.facts.length === 1 ? "" : "s"}</div>}
                  </div>
                  <Chip tone="blue">Talk ▸</Chip>
                </Card>
              </Link>
            );
          })}
          {data.list.some((c) => !data.unlocked.has(`${c.slug}:${c.id}`)) && (
            <>
              <SectionTitle>Meet them in stories</SectionTitle>
              <div className="grid grid-cols-2 gap-2">
                {data.list.filter((c) => !data.unlocked.has(`${c.slug}:${c.id}`)).map((c) => (
                  <Card key={`${c.slug}:${c.id}`} className="p-3 opacity-80"><div className="text-2xl" aria-hidden>🔒</div><div className="text-base font-bold">{c.skill}</div><div className="text-sm text-ink-soft">in <span className="zh">{c.storyTitle.zh}</span></div></Card>
                ))}
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}

export function TalkSession({ id }: { id: string }) {
  const [slug, characterId] = id.split(":") as [string, string];
  const [names, setNames] = useState({ partnerName: "小雨", learnerName: "Ivan" });
  const [dial, setDial] = useState<DialLevel>("B1+");
  const [name, setName] = useState<string>(characterId);
  const [round, setRound] = useState(0);
  useEffect(() => {
    void getProfile().then((p) => setNames({ partnerName: p.partnerName || "小雨", learnerName: p.displayName || "Ivan" })).catch(() => undefined);
    void getDial(slug, "B1+").then(setDial);
    void getJson("/api/story/companions", Res).then((r) => { const c = (r.companions as Companion[]).find((x) => x.slug === slug && x.id === characterId); if (c) setName(c.name); }).catch(() => undefined);
  }, [slug, characterId]);
  const ref = useMemo(() => ({ kind: "companion" as const, slug, characterId }), [slug, characterId]);
  const display = fillNames(name, names);
  return (
    <div className="space-y-3">
      <Link href="/talk" className="inline-flex min-h-11 items-center text-base font-semibold text-accent-ink">← Free Talk</Link>
      <h1 className="text-2xl font-extrabold">Talk with <span className="zh">{display}</span></h1>
      <LiveScene key={round} sceneRef={ref} dial={DIALS[dial]} names={names} title={`Free talk with ${display}`} showReport
        memoryFor={{ slug, characterId, name: display }} onDone={() => setRound((r) => r + 1)} />
    </div>
  );
}
