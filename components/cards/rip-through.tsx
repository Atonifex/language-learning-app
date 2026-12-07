"use client";
/**
 * Rip Through: speed mode. One card at a time, audio autoplays, ~3 s per card.
 * Tap to flip (≤ 90 ms CSS 3D flip), then swipe:
 *   → right = got it (Good, or Easy if fast)   ← left = missed (Again, comes back)
 *   ↑ up    = fuzzy (Hard)
 * Combo counter, synthesized sounds, haptics, surprise chests. Works offline: the
 * queue comes from IndexedDB and audio from the cache or the browser voice.
 */
import { clsx } from "clsx";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { Button, Card, haptic, ProgressBar } from "@/components/ui/primitives";
import { speak } from "@/lib/audio/speak";
import type { ChestContent } from "@/lib/rewards/bonus";
import { resetCombo, rewardAnswer } from "@/lib/rewards/engine";
import { playChest, playCombo, playCorrect, playSwipe, playWrong } from "@/lib/rewards/sounds";
import type { Rating } from "@/lib/schemas";
import { shortGloss } from "@/lib/srs/answers";
import type { SessionItem } from "@/lib/srs/queue";
import { recordReview } from "@/lib/srs/review";
import { ReviewSession } from "@/lib/srs/session";
import { suggestRating } from "@/lib/srs/suggest";
import { useUi } from "@/lib/store/ui";
import { ChestSheet } from "./chest-sheet";
import { useSwipe, type SwipeDir } from "./use-swipe";

const CARD_MS = 3000;

/** What each side of a rip card shows, per card type. */
function faces(it: SessionItem): { front: string; frontIsZh: boolean; audio?: string; rate?: number; back: string; backZh?: string; pinyin?: string } {
  const p = it.note.payload;
  switch (it.card.cardType) {
    case "listening":
      return { front: "🔊", frontIsZh: false, audio: p.fastSpeech?.natural ?? p.zh, back: shortGloss(p.en, 60), backZh: p.zh, pinyin: p.pinyin };
    case "fast_speech":
      return { front: "🔊", frontIsZh: false, audio: p.fastSpeech?.natural ?? p.zh, rate: 1.2, back: shortGloss(p.en, 60), backZh: p.fastSpeech?.careful ?? p.zh, pinyin: p.pinyin };
    case "register":
      return { front: p.registerPair?.textbook ?? shortGloss(p.en, 60), frontIsZh: Boolean(p.registerPair), back: "Casually:", backZh: p.registerPair?.casual ?? p.zh, pinyin: p.pinyin };
    default:
      return { front: p.zh, frontIsZh: true, audio: p.zh, back: shortGloss(p.en, 60), backZh: p.zh, pinyin: p.pinyin };
  }
}

function RipCard({ item, onDone }: { item: SessionItem; onDone: (dir: SwipeDir, flipped: boolean, ms: number) => void }) {
  const f = useMemo(() => faces(item), [item]);
  const [flipped, setFlipped] = useState(false);
  const [hint, setHint] = useState<SwipeDir | null>(null);
  const shownAt = useRef(0);
  const flippedRef = useRef(false);
  const { ref, fling } = useSwipe<HTMLDivElement>({
    enabled: ["left", "right", "up"],
    onHint: setHint,
    onTap: () => flip(),
    onSwipe: (d) => onDone(d, flippedRef.current, Date.now() - shownAt.current),
  });

  function flip() {
    if (flippedRef.current) return;
    flippedRef.current = true;
    setFlipped(true);
    haptic("tap");
    // Hearing the word on the back reinforces the sound-meaning link for silent fronts.
    if (f.backZh && !f.audio) void speak(f.backZh);
  }

  useEffect(() => {
    shownAt.current = Date.now();
    if (f.audio) void speak(f.audio, { rate: f.rate });
    // ~3 s per card: auto-reveal so the pace stays brisk (no penalty, he still rates).
    const t = window.setTimeout(() => flip(), CARD_MS);
    return () => window.clearTimeout(t);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- run once per card mount
  }, []);

  const label = hint === "right" ? "Got it" : hint === "left" ? "Missed" : hint === "up" ? "Fuzzy" : null;
  return (
    <div className="relative">
      <div ref={ref} className="touch-none select-none" style={{ willChange: "transform" }}>
        <div className="relative h-[52vh] max-h-[460px] min-h-[320px] [perspective:1000px]">
          <div className={clsx("relative h-full w-full transition-transform duration-[90ms] ease-out [transform-style:preserve-3d]", flipped && "[transform:rotateY(180deg)]")}>
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 rounded-3xl border-2 border-line bg-paper p-6 shadow-lg [backface-visibility:hidden]">
              <span lang={f.frontIsZh ? "zh-CN" : undefined} className={clsx("text-center", f.frontIsZh ? clsx("zh font-semibold", [...f.front].length > 6 ? "text-3xl leading-snug" : "text-6xl") : f.front === "🔊" ? "text-7xl" : "text-2xl font-semibold")}>{f.front}</span>
              <span className="text-base text-ink-soft">Tap to flip</span>
            </div>
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 rounded-3xl border-2 border-accent/40 bg-accent-tint p-6 text-center shadow-lg [backface-visibility:hidden] [transform:rotateY(180deg)]">
              {f.backZh && <span lang="zh-CN" className={clsx("zh font-semibold text-ink", [...f.backZh].length > 6 ? "text-2xl leading-snug" : "text-5xl")}>{f.backZh}</span>}
              {f.pinyin && <span className="text-xl text-ink">{f.pinyin}</span>}
              <span className="text-2xl font-bold text-ink">{f.back}</span>
              <span className="text-base text-ink">→ got it · ↑ fuzzy · ← missed</span>
            </div>
          </div>
        </div>
      </div>
      {label && <div className={clsx("pointer-events-none absolute left-1/2 top-4 -translate-x-1/2 rounded-full px-4 py-1 text-lg font-extrabold", hint === "right" ? "bg-good text-white" : hint === "left" ? "bg-bad text-white" : "bg-warn text-white")}>{label}</div>}
      <div className="mt-4 grid grid-cols-3 gap-2">
        <Button variant="secondary" aria-label="Missed" onClick={() => fling("left", () => onDone("left", flippedRef.current, Date.now() - shownAt.current))}>← Missed</Button>
        <Button variant="secondary" aria-label="Fuzzy" onClick={() => fling("up", () => onDone("up", flippedRef.current, Date.now() - shownAt.current))}>↑ Fuzzy</Button>
        <Button variant="good" aria-label="Got it" onClick={() => fling("right", () => onDone("right", flippedRef.current, Date.now() - shownAt.current))}>Got it →</Button>
      </div>
    </div>
  );
}

export function RipThrough({ items }: { items: SessionItem[] }) {
  const session = useMemo(() => new ReviewSession(items.map((it) => ({ key: it.card.id, item: it }))), [items]);
  const [, setVersion] = useState(0);
  const [combo, setCombo] = useState(0);
  const [xp, setXp] = useState(0);
  const [chest, setChest] = useState<ChestContent | null>(null);
  const fire = useUi((s) => s.reward);
  const busy = useRef(false);

  useEffect(() => { void resetCombo(); }, []);

  const current = session.current?.item;

  const done = async (dir: SwipeDir, flipped: boolean, ms: number) => {
    if (!current || busy.current) return;
    busy.current = true;
    const correct = dir !== "left";
    // Right = Good (Easy if he knew it before the flip and fast); up = Hard; left = Again.
    const rating: Rating = dir === "left" ? 1 : dir === "up" ? 2 : !flipped ? suggestRating({ correct: true, responseMs: ms, cardType: "recognition" }) : 3;
    if (correct) { playCorrect(combo); haptic("good"); } else { playWrong(); haptic("bad"); }
    playSwipe();
    try {
      const out = await recordReview({ card: current.card, rating, responseMs: ms, answer: { mode: "rip", dir, flipped } });
      current.card = out.card;
      session.answer(rating, new Date(out.card.due).getTime());
      const r = await rewardAnswer({ rating, cardType: current.card.cardType }, fire);
      setCombo(r.combo);
      setXp((x) => x + r.xp);
      if (r.events.some((e) => e.kind === "combo")) playCombo(r.combo);
      if (r.chest) { playChest(); setChest(r.chest); }
    } finally {
      busy.current = false;
      setVersion((v) => v + 1);
    }
  };

  if (!current) {
    return (
      <Card className="space-y-3 text-center">
        <div className="text-5xl" aria-hidden>⚡</div>
        <h2 className="text-2xl font-extrabold">Ripped through!</h2>
        <p className="text-lg text-ink">{session.done} swipes · {session.correct} right · +{xp} XP</p>
        <p className="text-base text-ink">Missed cards came back until they stuck.</p>
        <Link href="/cards"><Button className="w-full">Back to cards</Button></Link>
        <ChestSheet chest={chest} onClose={() => setChest(null)} />
      </Card>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-3">
        <ProgressBar value={session.progress} label="Rip Through progress" className="flex-1" />
        <span className={clsx("min-w-16 rounded-full px-3 py-1 text-center text-base font-extrabold", combo >= 5 ? "animate-pop bg-gold-tint text-gold" : "bg-canvas text-ink")} aria-label={`Combo ${combo}`}>🔥 {combo}</span>
      </div>
      <RipCard key={`${current.card.id}:${session.done}`} item={current} onDone={(d, f, ms) => void done(d, f, ms)} />
      <ChestSheet chest={chest} onClose={() => setChest(null)} />
    </div>
  );
}
