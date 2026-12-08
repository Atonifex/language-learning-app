"use client";
/**
 * Placement part 4: the 60-second speaking sample (spec 6.1). He picks a prompt,
 * then talks for up to a minute: the mic records (lib/audio/recorder, for the real
 * duration) while the browser's zh-CN recognizer transcribes. Typing is always
 * there as the fallback (no mic, quiet office, mock mode, tests).
 *
 * Scoring runs two checks in parallel: the placement rater (/api/placement/speaking:
 * fluency, grammar range, vocabulary, register + up to 3 items) and the Feedback
 * Engine's turn check on the same text. He sees four skill bars, one specific thing
 * he did well, and each item as said → better → why; those items become his first
 * error-log entries when placement finishes.
 */
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { clsx } from "clsx";
import { Button, Card, haptic } from "@/components/ui/primitives";
import { FeedbackItemDetail } from "@/components/feedback/feedback-item-detail";
import { micSupported, startRecording, type RecorderHandle } from "@/lib/audio/recorder";
import { speechRecognitionSupported } from "@/lib/realtime/speech-recognition";
import { getTurnFeedback } from "@/lib/feedback/client";
import { estimateSpeaking } from "@/lib/placement/speaking";
import { SPEAKING_PROMPTS, SPEAKING_SECONDS, type SpeakingPrompt } from "@/lib/placement/items";
import { placementErrorItems, type SpeakingResult } from "@/lib/placement/learner-model";
import type { PinyinMode } from "@/lib/schemas";
import { NarratorSays } from "../narrator-says";
import { listenFor, type LongListen } from "./long-listen";

const noop = () => () => undefined;
const fill = (s: string, partner: string) => s.replaceAll("{partnerName}", partner);
const hanCount = (t: string) => [...t].filter((c) => /\p{Script=Han}/u.test(c)).length;

const SKILL_LABEL: { key: keyof SpeakingResult["estimate"]["skills"]; label: string; note: string }[] = [
  { key: "fluency", label: "Fluency", note: "pace and keeping sentences going" },
  { key: "grammarRange", label: "Grammar range", note: "linking words and structures" },
  { key: "vocabulary", label: "Vocabulary", note: "range beyond everyday basics" },
  { key: "register", label: "Register", note: "relaxed, natural male tone" },
];

export function Speaking({ result, partnerName, pinyinMode, onResult, onNext }: {
  result?: SpeakingResult;
  partnerName: string;
  pinyinMode: PinyinMode;
  onResult: (r: SpeakingResult) => Promise<void>;
  onNext: () => void;
}) {
  const [prompt, setPrompt] = useState<SpeakingPrompt>(SPEAKING_PROMPTS[0]!);
  const [text, setText] = useState("");
  const [phase, setPhase] = useState<"idle" | "listening" | "scoring">("idle");
  const [left, setLeft] = useState(SPEAKING_SECONDS);
  const [error, setError] = useState<string | null>(null);
  const [via, setVia] = useState<"voice" | "text">("text");
  const [duration, setDuration] = useState<number | undefined>();
  const voice = useSyncExternalStore(noop, () => speechRecognitionSupported(), () => false);
  const listen = useRef<LongListen | null>(null);
  const rec = useRef<RecorderHandle | null>(null);
  const startedAt = useRef(0);

  useEffect(() => () => { listen.current?.stop(); rec.current?.cancel(); }, []);

  // Countdown while listening; at zero, stop.
  useEffect(() => {
    if (phase !== "listening") return;
    const t = setInterval(() => {
      const l = Math.max(0, SPEAKING_SECONDS - Math.round((Date.now() - startedAt.current) / 1000));
      setLeft(l);
      if (l === 0) void stop();
    }, 250);
    return () => clearInterval(t);
  }, [phase]);

  const start = async () => {
    setError(null);
    haptic();
    const h = listenFor(SPEAKING_SECONDS * 1000, setText);
    if (!h) { setError("Speech recognition isn't available here. Type your answer instead."); return; }
    listen.current = h;
    startedAt.current = Date.now();
    setVia("voice");
    setLeft(SPEAKING_SECONDS);
    setPhase("listening");
    // The recording gives the true speaking time; if the mic is busy or blocked we
    // still have the transcript and the wall clock, so failure here is not fatal.
    if (micSupported()) rec.current = await startRecording({ maxMs: SPEAKING_SECONDS * 1000 }).catch(() => null);
    // The recognizer can also end on its own (time up, mic lost): wrap up the same way.
    void h.result.then((t) => { setText(t); if (listen.current === h) void stop(); });
  };

  async function stop() {
    listen.current?.stop();
    listen.current = null;
    const r = rec.current;
    rec.current = null;
    const secs = r ? (await r.stop()).durationMs / 1000 : (Date.now() - startedAt.current) / 1000;
    setDuration(Math.min(180, secs));
    setPhase("idle");
  }

  const submit = async () => {
    const transcript = text.trim();
    if (hanCount(transcript) < 5) { setError("Say or type a few sentences first (at least a handful of characters)."); return; }
    haptic();
    setError(null);
    setPhase("scoring");
    const zhPrompt = fill(prompt.zh, partnerName);
    const [est, turn] = await Promise.allSettled([
      estimateSpeaking({ prompt: zhPrompt, transcript: transcript.slice(0, 2000), via, durationSec: via === "voice" ? duration : undefined, partnerName: partnerName.slice(0, 16) }),
      getTurnFeedback({ context: "placement", text: transcript.slice(0, 500), situation: `Placement speaking sample. Prompt: ${zhPrompt}`.slice(0, 600) }),
    ]);
    if (est.status === "rejected") {
      setPhase("idle");
      setError("I couldn't score that just now (offline or busy). Try again, or skip this part.");
      haptic("bad");
      return;
    }
    const tf = turn.status === "fulfilled" ? turn.value : null;
    const r: SpeakingResult = {
      promptId: prompt.id,
      prompt: zhPrompt,
      transcript,
      via,
      durationSec: via === "voice" ? duration : undefined,
      estimate: { skills: est.value.skills, summary: est.value.summary, didWell: est.value.didWell, items: est.value.items, structuresUsed: est.value.structuresUsed },
      turnItems: tf?.items ?? [],
      praise: tf?.praise,
    };
    await onResult(r);
    haptic(r.estimate.items.some((i) => i.severity <= 2) ? "bad" : "good");
    setPhase("idle");
  };

  if (result) {
    const items = placementErrorItems(result);
    return (
      <div className="space-y-4" data-testid="speaking-result">
        <Card className="space-y-3">
          <p className="text-sm font-bold uppercase tracking-wide text-ink-soft">Your minute, rated</p>
          {SKILL_LABEL.map((s) => {
            const v = result.estimate.skills[s.key];
            return (
              <div key={s.key}>
                <div className="flex justify-between text-base"><span className="font-semibold">{s.label} <span className="font-normal text-ink-soft">· {s.note}</span></span><span className="font-bold">{v}</span></div>
                <div className="mt-1 h-2.5 overflow-hidden rounded-full bg-line"><div className={clsx("h-full rounded-full", v >= 65 ? "bg-good" : v >= 45 ? "bg-accent" : "bg-warn")} style={{ width: `${v}%` }} /></div>
              </div>
            );
          })}
          <p className="text-base text-ink">{result.estimate.summary}</p>
          <p className="rounded-2xl bg-good-tint px-4 py-3 text-base text-good"><span className="font-bold">What worked: </span><span className="text-ink">{result.praise ?? result.estimate.didWell}</span></p>
        </Card>
        {items.length > 0 ? (
          <div className="space-y-3">
            <p className="text-lg font-bold">{items.length === 1 ? "One thing to upgrade" : `${items.length} things to upgrade`}</p>
            {items.map((it, i) => <Card key={i}><FeedbackItemDetail item={it} /></Card>)}
          </div>
        ) : (
          <p className="rounded-2xl bg-good-tint px-4 py-3 text-base text-good">Nothing to fix in that sample: clean, natural Chinese.</p>
        )}
        <Button className="w-full" onClick={onNext} data-testid="speaking-next">Continue to read-aloud</Button>
      </div>
    );
  }

  return (
    <div className="space-y-4" data-testid="speaking">
      <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Topic">
        {SPEAKING_PROMPTS.map((p) => (
          <button key={p.id} type="button" role="radio" aria-checked={prompt.id === p.id} disabled={phase !== "idle"} onClick={() => setPrompt(p)}
            className={clsx("min-h-12 rounded-2xl border px-3 text-base font-semibold", prompt.id === p.id ? "border-accent bg-accent-tint text-accent-ink" : "border-line bg-paper text-ink")}
            data-testid={`prompt-${p.id}`}>
            {p.id === "weekend" ? "Your weekend" : `${partnerName}'s hometown`}
          </button>
        ))}
      </div>
      <NarratorSays key={prompt.id} line={{ zh: fill(prompt.zh, partnerName), en: fill(prompt.en, partnerName) }} autoPlay pinyinMode={pinyinMode} sub={prompt.hint} />

      {voice && (
        <div className="flex items-center gap-3">
          {phase === "listening" ? (
            <Button size="lg" variant="bad" className="flex-1" onClick={() => void stop()} data-testid="speak-stop">■ Stop · {left}s</Button>
          ) : (
            <Button size="lg" className="flex-1" onClick={() => void start()} disabled={phase === "scoring"} data-testid="speak-start">🎙 Speak for up to {SPEAKING_SECONDS}s</Button>
          )}
        </div>
      )}

      <label className="block space-y-1">
        <span className="text-base font-semibold">{voice ? "Transcript (fix anything it misheard), or type instead" : "Type your answer (no speech recognition in this browser)"}</span>
        <textarea value={text} onChange={(e) => setText(e.target.value)} rows={5} lang="zh-CN" maxLength={2000}
          placeholder="我周末……" className="zh w-full rounded-2xl border border-line bg-paper p-3 text-lg" data-testid="speaking-text" />
      </label>
      {error && <p role="alert" className="rounded-2xl bg-bad-tint px-4 py-3 text-base text-bad">{error}</p>}
      <Button size="lg" className="w-full" onClick={() => void submit()} disabled={phase !== "idle"} data-testid="speaking-submit">
        {phase === "scoring" ? "Listening back…" : "Get my feedback"}
      </Button>
    </div>
  );
}
