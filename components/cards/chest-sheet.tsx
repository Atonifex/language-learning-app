"use client";
/** The opened surprise chest: a fun fact, a fast-speech gem, a postcard or a double-XP window. */
import { useEffect, useState } from "react";
import { Button, Sheet } from "@/components/ui/primitives";
import { getProfile, personalize } from "@/lib/local/profile";
import type { ChestContent } from "@/lib/rewards/bonus";
import { AudioButton } from "./parts";

export function ChestSheet({ chest, onClose }: { chest: ChestContent | null; onClose: () => void }) {
  const [names, setNames] = useState({ partnerName: "小雨", displayName: "Ivan" });
  useEffect(() => { void getProfile().then((p) => setNames({ partnerName: p.partnerName, displayName: p.displayName })); }, []);
  if (!chest) return null;
  return (
    <Sheet open onClose={onClose} title={<span>🎁 {chest.title}</span>}>
      <div className="space-y-4">
        {chest.kind === "fun_fact" && (
          <div className="space-y-2">
            {chest.zh && <div className="flex items-center gap-3"><AudioButton text={chest.zh} /><span lang="zh-CN" className="zh text-3xl">{chest.zh}</span></div>}
            <p className="text-lg text-ink">{chest.text}</p>
          </div>
        )}
        {chest.kind === "fast_speech_gem" && (
          <div className="space-y-2">
            <p className="text-base text-ink-soft">How people really say it:</p>
            <div className="flex items-center gap-3"><AudioButton text={chest.careful} label="Careful form" /><span lang="zh-CN" className="zh text-2xl">{chest.careful}</span></div>
            <div className="flex items-center gap-3"><AudioButton text={chest.natural} rate={1.2} label="Natural form" /><span lang="zh-CN" className="zh text-2xl font-bold">{chest.natural}</span><span className="text-base text-ink-soft">{chest.romanization}</span></div>
            <p className="text-lg text-ink">{chest.en}</p>
          </div>
        )}
        {chest.kind === "postcard" && (
          <div className="rounded-2xl border-2 border-gold/40 bg-gold-tint p-4">
            <p className="text-sm font-bold uppercase tracking-wide text-gold">From {personalize(chest.from, names)}</p>
            <div className="mt-2 flex items-start gap-3"><AudioButton text={personalize(chest.zh, names)} /><p lang="zh-CN" className="zh text-xl text-ink">{personalize(chest.zh, names)}</p></div>
            <p className="mt-1 text-base text-ink">{personalize(chest.en, names)}</p>
          </div>
        )}
        {chest.kind === "double_xp" && <p className="text-lg text-ink">Your next {chest.cards} answers earn double XP. Go!</p>}
        <Button className="w-full" onClick={onClose}>Keep going</Button>
      </div>
    </Sheet>
  );
}
