"use client";
/**
 * A review session: mixed, interleaved card types, generation before reveal, instant
 * feedback, a suggested rating Ivan can override with one tap, rewards on a variable
 * schedule, and Again cards coming back a few cards later (same-session relearning).
 *
 * Used by /cards/review and, through its props, by the Daily 15 warm-up step.
 */
import { clsx } from "clsx";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button, Card, Chip, haptic, ProgressBar } from "@/components/ui/primitives";
import { getProfile } from "@/lib/local/profile";
import { resetCombo, rewardAnswer } from "@/lib/rewards/engine";
import type { ChestContent } from "@/lib/rewards/bonus";
import { playChest, playCombo, playCorrect, playWrong } from "@/lib/rewards/sounds";
import type { Rating } from "@/lib/schemas";
import { intervalLabel, previewDue } from "@/lib/srs/fsrs";
import { distractorPool, type Distractor, type SessionItem } from "@/lib/srs/queue";
import { recordReview } from "@/lib/srs/review";
import { recordCardSuccess } from "@/lib/feedback/card-success";
import { ReviewSession } from "@/lib/srs/session";
import { suggestRating } from "@/lib/srs/suggest";
import { useUi } from "@/lib/store/ui";
import { CardFront, TYPE_LABEL } from "./card-front";
import { ChestSheet } from "./chest-sheet";
import { CardBack, FeedbackBanner, RatingBar } from "./parts";
import type { Answer } from "./types";

type Summary = { reviewed: number; correct: number; xp: number; bestCombo: number; missed: string[] };

export function ReviewSessionView({ items, onDone, doneHref = "/cards" }: { items: SessionItem[]; onDone?: (s: Summary) => void; doneHref?: string }) {
  const session = useMemo(() => new ReviewSession(items.map((it) => ({ key: it.card.id, item: it }))), [items]);
  const [, setVersion] = useState(0);
  const [pool, setPool] = useState<Distractor[]>([]);
  const [retention, setRetention] = useState(0.9);
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [startedAt, setStartedAt] = useState(() => Date.now());
  const [saving, setSaving] = useState(false);
  const [combo, setCombo] = useState(0);
  const [chest, setChest] = useState<ChestContent | null>(null);
  const summary = useRef<Summary>({ reviewed: 0, correct: 0, xp: 0, bestCombo: 0, missed: [] });
  const fire = useUi((s) => s.reward);
  const toast = useUi((s) => s.toast);
  const [finished, setFinished] = useState<Summary | null>(null);
  const feedbackRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    void distractorPool().then(setPool);
    void getProfile().then((p) => setRetention(p.targetRetention));
    void resetCombo();
  }, []);

  const current = session.current?.item;

  // On a phone the answer options fill the screen, so the verdict and its "why" land
  // below the fold, under the sticky rating bar. Bring them into view on every answer.
  useEffect(() => {
    if (!answer) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    feedbackRef.current?.scrollIntoView({ block: "start", behavior: reduce ? "auto" : "smooth" });
  }, [answer]);

  const onAnswer = useCallback((a: Answer) => {
    setAnswer(a);
    // Instant sensory feedback (< 100 ms): sound + haptic, before any network or DB work.
    if (a.correct) { playCorrect(combo); haptic("good"); } else { playWrong(); haptic("bad"); }
  }, [combo]);

  const suggested: Rating = useMemo(() => {
    if (!answer || !current) return 3;
    return answer.suggested && answer.correct ? answer.suggested : suggestRating({ correct: answer.correct, responseMs: answer.responseMs, cardType: current.card.cardType, score: answer.score, helped: answer.helped });
  }, [answer, current]);

  const intervals = useMemo(() => {
    if (!current) return { 1: "", 2: "", 3: "", 4: "" } as Record<Rating, string>;
    const now = new Date();
    const p = previewDue(current.card.fsrs, now, { retention });
    return { 1: intervalLabel(now, p[1]), 2: intervalLabel(now, p[2]), 3: intervalLabel(now, p[3]), 4: intervalLabel(now, p[4]) };
  }, [current, retention]);

  const rate = async (rating: Rating) => {
    if (!current || !answer || saving) return;
    setSaving(true);
    try {
      const out = await recordReview({ card: current.card, rating, suggestedRating: suggested, responseMs: answer.responseMs, answer: { given: answer.given, correct: answer.correct } });
      // A judged-correct answer on a card that fixes a habit (pattern cards, Upgrade
      // Report and game-miss cards) is a correct use of it: count it toward "fixed".
      if (answer.correct && rating >= 3) void recordCardSuccess(current.note);
      // Keep the in-memory copy fresh so a returning card shows its new intervals.
      current.card = out.card;
      session.answer(rating, new Date(out.card.due).getTime());
      const r = await rewardAnswer({ rating, cardType: current.card.cardType }, fire);
      setCombo(r.combo);
      const s = summary.current;
      s.reviewed++; s.xp += r.xp; s.bestCombo = Math.max(s.bestCombo, r.combo);
      if (rating > 1) s.correct++; else if (!s.missed.includes(current.note.payload.zh)) s.missed.push(current.note.payload.zh);
      if (r.events.some((e) => e.kind === "combo")) playCombo(r.combo);
      if (r.chest) { playChest(); setChest(r.chest); }
      if (out.leechNow) toast(`${current.note.payload.zh} keeps slipping, so it's parked in Leeches with a rescue kit.`, "warn");
    } finally {
      setSaving(false);
      setAnswer(null);
      setStartedAt(Date.now());
      setVersion((v) => v + 1);
      if (session.isDone) { const final = { ...summary.current }; setFinished(final); onDone?.(final); }
    }
  };

  if (finished || !current) {
    const s = finished ?? { reviewed: 0, correct: 0, xp: 0, bestCombo: 0, missed: [] };
    return (
      <Card className="space-y-4 text-center">
        <div className="text-5xl" aria-hidden>🎉</div>
        <h2 className="text-2xl font-extrabold">Session done</h2>
        <p className="text-lg text-ink">{s.reviewed} reviews · {s.reviewed ? Math.round((s.correct / s.reviewed) * 100) : 0}% right · +{s.xp} XP · best combo {s.bestCombo}</p>
        {s.missed.length > 0 && <p className="text-base text-ink">Coming back soon: <span lang="zh-CN" className="zh">{s.missed.slice(0, 8).join("、")}</span></p>}
        <Link href={doneHref}><Button className="w-full">Back to cards</Button></Link>
        <ChestSheet chest={chest} onClose={() => setChest(null)} />
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <ProgressBar value={session.progress} label="Session progress" className="flex-1" />
        <span className="text-sm font-semibold text-ink-soft">{session.remaining} left</span>
      </div>
      <div className="flex items-center justify-between">
        <Chip tone="neutral">{TYPE_LABEL[current.card.cardType]}</Chip>
        <div className="flex items-center gap-2">
          {current.card.fsrs.state === 0 && <Chip tone="blue">New</Chip>}
          {combo >= 3 && <Chip tone="gold" className={clsx(combo >= 5 && "animate-pop")}>🔥 {combo}</Chip>}
        </div>
      </div>
      <CardFront key={`${current.card.id}:${session.done}`} item={current} pool={pool} startedAt={startedAt} answered={answer !== null} onAnswer={onAnswer} />
      {answer && (
        <div ref={feedbackRef} className="scroll-mt-20 space-y-3">
          <FeedbackBanner v={{ correct: answer.correct, why: answer.why, answer: answer.expected, answerEn: answer.expectedEn, natural: answer.natural, given: answer.given }} />
          <CardBack note={current.note} />
          <p className="text-center text-sm text-ink-soft">Suggested rating is highlighted. Tap another to override.</p>
          <div className="sticky bottom-24 z-10 rounded-3xl bg-canvas/95 py-2 backdrop-blur">
            <RatingBar suggested={suggested} intervals={intervals} onRate={(r) => void rate(r)} disabled={saving} />
          </div>
        </div>
      )}
      <ChestSheet chest={chest} onClose={() => setChest(null)} />
    </div>
  );
}
