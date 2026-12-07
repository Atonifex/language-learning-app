"use client";
/**
 * The 2-minute News Desk discussion with the Narrator (spec 6.9). Ivan answers the
 * discussion prompt by voice (browser dictation) or typing; each line gets Feedback
 * Engine chips (turn feedback, spec 6.6 layer 2) while the Narrator replies with a
 * reaction and one follow-up question. When the 2 minutes are up (or he taps Wrap
 * up) the Narrator closes and an Upgrade Report gives the top fixes.
 *
 * Feedback never blocks the conversation: the Narrator's reply and the chips load in
 * parallel, and a missing feedback route only hides the chips.
 */
import { useEffect, useRef, useState } from "react";
import { z } from "zod";
import { clsx } from "clsx";
import type { GradedVersion, NewsItem, TurnFeedback, UpgradeReport } from "@/lib/schemas";
import { BilingualLine } from "@/lib/schemas";
import { getTurnFeedback, getUpgradeReport } from "@/lib/feedback/client";
import { recordFeedback } from "@/lib/feedback/error-log";
import { postJson, ApiError } from "@/lib/client/api";
import { speak } from "@/lib/audio/speak";
import { Button, Card, haptic } from "@/components/ui/primitives";
import { ZhText } from "@/components/zh/zh-text";
import { TurnChips, UpgradeReportView } from "@/components/feedback";
import { useUi } from "@/lib/store/ui";
import { useDictation } from "./dictation";
import { recordDiscussionTurn } from "./news-store";

const DISCUSSION_SECONDS = 120;
const Reply = z.object({ narrator: BilingualLine, mock: z.boolean().default(false) });

type Turn =
  | { who: "narrator"; zh: string; en: string }
  | { who: "you"; zh: string; feedback?: TurnFeedback | null; loading?: boolean };

export function Discussion({ item, version }: { item: NewsItem; version: GradedVersion }) {
  const prompt = version.discussionPrompt;
  const [turns, setTurns] = useState<Turn[]>([{ who: "narrator", zh: prompt.zh, en: prompt.en }]);
  const [text, setText] = useState("");
  const [viaVoice, setViaVoice] = useState(false);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [now, setNow] = useState(Date.now());
  const [phase, setPhase] = useState<"talk" | "wrapping" | "done">("talk");
  const [report, setReport] = useState<UpgradeReport | null>(null);
  const [busy, setBusy] = useState(false);
  const [showEn, setShowEn] = useState(false);
  const dict = useDictation();
  const toast = useUi((s) => s.toast);
  const endRef = useRef<HTMLDivElement>(null);

  const left = startedAt ? Math.max(0, DISCUSSION_SECONDS - Math.floor((now - startedAt) / 1000)) : DISCUSSION_SECONDS;

  useEffect(() => {
    if (!startedAt || phase !== "talk") return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [startedAt, phase]);

  useEffect(() => { endRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }); }, [turns.length]);

  const youTurns = turns.filter((t): t is Extract<Turn, { who: "you" }> => t.who === "you");

  async function narratorReply(line: string, final: boolean): Promise<{ zh: string; en: string } | null> {
    try {
      const r = await postJson("/api/news/discuss", {
        title: version.title.slice(0, 120),
        body: version.body.slice(0, 900),
        prompt,
        history: turns.slice(-12).map((t) => ({ who: t.who, zh: t.zh.slice(0, 400) })),
        text: line.slice(0, 400),
        final,
      }, Reply);
      return r.narrator;
    } catch (err) {
      if (err instanceof ApiError && err.isBudget) toast("Today's AI budget is used up; the Narrator will be back tomorrow.", "warn");
      return null;
    }
  }

  async function send() {
    const line = text.trim();
    if (!line || busy || phase !== "talk") return;
    haptic();
    setBusy(true);
    setText("");
    if (!startedAt) setStartedAt(Date.now());
    const idx = turns.length;
    setTurns((t) => [...t, { who: "you", zh: line, loading: true }]);
    const attempt = await recordDiscussionTurn(item, prompt.zh, line, viaVoice);
    setViaVoice(false);
    const timeUp = startedAt !== null && Date.now() - startedAt >= DISCUSSION_SECONDS * 1000;

    // Feedback chips and the Narrator's reply run in parallel.
    const fb = getTurnFeedback({ context: "news", text: line, situation: `${version.title}. Discussion: ${prompt.zh}`.slice(0, 600), character: "说书人 (the Narrator, friendly)" })
      .then(async (f) => {
        await recordFeedback(f.items, { level: "turn", data: f, attemptId: attempt.id });
        return f as TurnFeedback;
      })
      .catch(() => null);
    const reply = narratorReply(line, timeUp);
    const [f, r] = await Promise.all([fb, reply]);
    setTurns((t) => {
      const next = [...t];
      next[idx] = { who: "you", zh: line, feedback: f, loading: false };
      if (r) next.push({ who: "narrator", ...r });
      return next;
    });
    if (f) haptic(f.verdict === "green" ? "good" : f.verdict === "red" ? "bad" : "tap");
    if (r) void speak(r.zh);
    setBusy(false);
    if (timeUp) void finish(true);
  }

  async function finish(alreadyWrapped = false) {
    if (phase !== "talk") return;
    setPhase("wrapping");
    const said = [...youTurns.map((t) => t.zh), text.trim()].filter(Boolean);
    if (!alreadyWrapped && said.length > 0) {
      const r = await narratorReply(said[said.length - 1]!, true);
      if (r) { setTurns((t) => [...t, { who: "narrator", ...r }]); void speak(r.zh); }
    }
    if (said.length > 0) {
      try {
        const rep = await getUpgradeReport({ context: "news", turns: said.slice(0, 40).map((s) => ({ text: s.slice(0, 500), situation: prompt.zh.slice(0, 300) })) });
        await recordFeedback([], { level: "report", data: rep });
        setReport(rep);
      } catch {
        // No report (offline, budget, or the engine isn't deployed): the turn chips already gave feedback.
      }
    }
    setPhase("done");
  }

  return (
    <section aria-label="Discussion with the Narrator" className="space-y-3">
      <div className="flex items-center justify-between">
        <p className="text-sm font-semibold text-ink-soft">{startedAt ? (phase === "talk" ? `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")} left` : "Finished") : "2 minutes · voice or type"}</p>
        <button type="button" onClick={() => setShowEn((v) => !v)} className="min-h-11 rounded-full px-3 text-sm font-semibold text-accent-ink hover:bg-accent-tint">{showEn ? "Hide English" : "Show English"}</button>
      </div>

      <div className="space-y-3">
        {turns.map((t, i) =>
          t.who === "narrator" ? (
            <div key={i} className="flex gap-2">
              <span aria-hidden className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-gold-tint text-lg">📜</span>
              <div className="rounded-3xl rounded-tl-md border border-line bg-paper p-3">
                <div className="flex items-start gap-2">
                  <ZhText starSource="news" text={t.zh} size="md" />
                  <button type="button" aria-label="Play" onClick={() => void speak(t.zh)} className="min-h-11 min-w-11 rounded-full text-lg hover:bg-canvas">🔊</button>
                </div>
                {showEn && <p className="mt-1 text-sm text-ink-soft">{t.en}</p>}
              </div>
            </div>
          ) : (
            <div key={i} className="ml-8 space-y-2">
              <div className="rounded-3xl rounded-tr-md bg-accent-tint p-3 text-ink"><ZhText starSource="news" text={t.zh} size="md" /></div>
              <TurnChips feedback={t.feedback ?? null} loading={t.loading} />
              {t.feedback === null && !t.loading && <p className="text-sm text-ink-soft">Feedback isn&apos;t available right now; the conversation still counts.</p>}
            </div>
          ),
        )}
        <div ref={endRef} />
      </div>

      {phase === "talk" && (
        <Card className="space-y-3 p-4">
          <label htmlFor="discuss-input" className="sr-only">Your answer in Chinese</label>
          <textarea
            id="discuss-input"
            lang="zh-CN"
            rows={3}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="用中文说说你的看法…"
            className="zh w-full resize-none rounded-2xl border border-line bg-canvas p-3 text-lg text-ink"
          />
          {dict.error && <p className="text-sm text-bad">{dict.error}</p>}
          <div className="flex gap-2">
            {dict.supported && (
              <Button
                variant={dict.listening ? "bad" : "secondary"}
                className="flex-1"
                onClick={() => (dict.listening ? dict.stop() : dict.start((t) => { setText(t); setViaVoice(true); }))}
              >
                {dict.listening ? "■ Stop" : "🎙️ Speak"}
              </Button>
            )}
            <Button className="flex-1" onClick={() => void send()} disabled={!text.trim() || busy}>{busy ? "…" : "Send"}</Button>
          </div>
          {youTurns.length > 0 && (
            <Button variant="ghost" className="w-full" onClick={() => void finish()}>Wrap up</Button>
          )}
        </Card>
      )}

      {phase === "wrapping" && <p role="status" className="text-ink-soft">The Narrator is writing your report…</p>}
      {phase === "done" && report && <UpgradeReportView report={report} context="news" />}
      {phase === "done" && !report && youTurns.length > 0 && (
        <p className={clsx("rounded-2xl bg-good-tint p-3 text-good")}>Discussion saved: {youTurns.length} turn{youTurns.length === 1 ? "" : "s"}. Your feedback chips are above.</p>
      )}
    </section>
  );
}
