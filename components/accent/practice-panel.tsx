"use client";
/**
 * The record → score → compare loop shared by the Tuner, Drills, Shadowing and
 * Intonation screens:
 *   listen to the male model (0.8× or 1.0×) → record (or shadow over the model) →
 *   Azure accuracy (or mock) + our tone grader → tuner chart with per-syllable colours,
 *   one specific tip, what was off and why → A/B replay, loop, slow → retry.
 * Every scored attempt is saved (attempts, feedback, error log) by lib/accent/log.ts.
 */
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { clsx } from "clsx";
import { Button, Card, Chip, haptic } from "@/components/ui/primitives";
import { micSupported, startRecording, type RecorderHandle, type Recording } from "@/lib/audio/recorder";
import { scorePronunciation } from "@/lib/feedback/client";
import { analyzeAttempt, type AttemptAnalysis, type Pron } from "@/lib/accent/analyze";
import { modelCurves, playBlob, playModel, stopAll } from "@/lib/accent/audio";
import { surfaceLabel } from "@/lib/accent/expected";
import { getBaselineHz, saveAccentAttempt } from "@/lib/accent/log";
import { templateCurves, type ModelCurves } from "@/lib/accent/model-contour";
import type { ExpectedSyllable } from "@/lib/accent/tones";
import { PitchTuner } from "./pitch-tuner";

export type PracticeItem = {
  text: string;
  expected: ExpectedSyllable[];
  ref: string; // attempt ref, "accent:<drill>:<index>"
  drillTarget?: string;
  ssmlRef?: string; // model audio from the allowlisted SSML route
  fallbackText?: string;
};

type Phase = "idle" | "recording" | "analyzing" | "done";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

type PanelProps = {
  item: PracticeItem;
  voice: string;
  cue?: ReactNode;
  /** echo = listen, then repeat; overlay = speak along while the model plays (shadowing). */
  mode?: "echo" | "overlay";
  maxMs?: number;
  onScored?: (a: AttemptAnalysis, pron: Pron | null) => void;
  renderExtra?: (a: AttemptAnalysis) => ReactNode;
  showTargetFirst?: boolean;
  /** Model playback speeds offered (shadowing uses 0.8 / 0.9 / 1.0). */
  rates?: number[];
};

/**
 * Keyed wrapper: a new sentence (or voice) remounts the inner panel, so every piece of
 * per-take state (recording, analysis, loop) resets without effects juggling it.
 */
export function PracticePanel(props: PanelProps) {
  const k = [props.item.text, props.item.ssmlRef ?? "", props.voice, props.item.expected.map((e) => e.char + e.surface).join("")].join("|");
  return <PanelInner key={k} {...props} />;
}

function PanelInner({ item, voice, cue, mode = "echo", maxMs = 8000, onScored, renderExtra, showTargetFirst = true, rates = [0.8, 1] }: PanelProps) {
  const [phase, setPhase] = useState<Phase>("idle");
  const [rate, setRate] = useState(1);
  const [model, setModel] = useState<ModelCurves>(() => templateCurves(item.expected));
  const [analysis, setAnalysis] = useState<AttemptAnalysis | null>(null);
  const [pron, setPron] = useState<Pron | null>(null);
  const [rec, setRec] = useState<Recording | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [level, setLevel] = useState(0);
  const [looping, setLooping] = useState(false);
  const [slowMe, setSlowMe] = useState(false);
  const handle = useRef<RecorderHandle | null>(null);
  const finishing = useRef(false);
  const loopRef = useRef(false);

  // Load the model's real contour (TTS clip) once; the template shows meanwhile.
  useEffect(() => {
    let alive = true;
    void modelCurves(item.text, item.expected, { voice, ssmlRef: item.ssmlRef }).then((m) => { if (alive) setModel(m); });
    return () => { alive = false; loopRef.current = false; handle.current?.cancel(); stopAll(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the keyed wrapper remounts on item change
  }, []);

  // Live mic meter while recording.
  useEffect(() => {
    if (phase !== "recording") return;
    let raf = 0;
    const tick = () => { setLevel(handle.current?.level() ?? 0); raf = requestAnimationFrame(tick); };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [phase]);

  const listen = useCallback((r = rate) => playModel(item.text, { voice, rate: r, ssmlRef: item.ssmlRef, fallbackText: item.fallbackText }), [item, voice, rate]);

  const finish = useCallback(async (r: Recording) => {
    if (finishing.current) return;
    finishing.current = true;
    handle.current = null;
    stopAll();
    setRec(r);
    setPhase("analyzing");
    try {
      // Azure (or its mock) is optional: tone grading still works offline.
      const p = await scorePronunciation(r.wav16k, item.text).catch(() => null);
      const a = analyzeAttempt({ samples: r.samples, sampleRate: r.sampleRate, expected: item.expected, pron: p, baselineHz: await getBaselineHz() });
      setPron(p);
      setAnalysis(a);
      setPhase("done");
      const ok = a.tones.syllables.every((s) => s.verdict === "good" || s.verdict === "unclear") && (a.scores.azure ?? 100) >= 80;
      haptic(ok ? "good" : "bad");
      void saveAccentAttempt({ ref: item.ref, text: item.text, analysis: a, pron: p, drillTarget: item.drillTarget }).catch(() => undefined);
      onScored?.(a, p);
    } catch {
      setError("Something went wrong analysing that take. Try again.");
      setPhase("idle");
    } finally {
      finishing.current = false;
    }
  }, [item, onScored]);

  const record = async () => {
    setError(null);
    if (!micSupported()) { setError("This browser can't record audio. Use Chrome on your phone."); return; }
    stopAll();
    loopRef.current = false; setLooping(false);
    haptic();
    try {
      finishing.current = false;
      const h = await startRecording({ maxMs, onAutoStop: (r) => void finish(r) });
      handle.current = h;
      setPhase("recording");
      if (mode === "overlay") {
        // Shadowing: speak along with the model. Headphones keep the model out of the mic.
        void listen().then(async () => { await sleep(1200); if (handle.current === h) void finish(await h.stop()); });
      }
    } catch {
      setError("Microphone blocked. Allow mic access for this site in Chrome settings, then try again.");
    }
  };

  const stop = async () => {
    const h = handle.current;
    if (h) void finish(await h.stop());
  };

  const playMe = () => { if (rec) void playBlob(rec.wav16k, slowMe ? 0.75 : 1); };

  const toggleLoop = async () => {
    if (looping) { loopRef.current = false; setLooping(false); stopAll(); return; }
    if (!rec) return;
    loopRef.current = true; setLooping(true);
    // A/B loop: you, then the model, until stopped. Hearing both back to back is
    // what trains the musician's ear to spot the difference.
    while (loopRef.current) {
      await playBlob(rec.wav16k, slowMe ? 0.75 : 1);
      if (!loopRef.current) break;
      await sleep(350);
      await listen(slowMe ? 0.8 : rate);
      await sleep(700);
    }
  };

  const abOnce = async () => {
    if (!rec) return;
    await playBlob(rec.wav16k, slowMe ? 0.75 : 1);
    await sleep(350);
    await listen(slowMe ? 0.8 : rate);
  };

  const tunerSyllables = item.expected.map((e) => ({ char: e.char, pinyin: e.pinyin, toneLabel: surfaceLabel(e.surface) }));
  // Spec 6.6: at most 3 items per attempt, confident errors first.
  const allIssues = analysis?.tones.syllables.filter((s) => s.verdict === "wrong" || s.verdict === "close") ?? [];
  const issues = [...allIssues].sort((a, b) => Number(b.verdict === "wrong") - Number(a.verdict === "wrong") || b.confidence - a.confidence).slice(0, 3).sort((a, b) => a.index - b.index);

  return (
    <div className="space-y-4" data-testid="practice-panel">
      {cue && <p className="rounded-2xl bg-accent-tint px-4 py-3 text-base text-accent-ink">{cue}</p>}

      <div className="flex flex-wrap items-center gap-2">
        <Button variant="secondary" onClick={() => void listen()} aria-label="Play model">▶ Listen</Button>
        <div role="radiogroup" aria-label="Model speed" className="flex rounded-2xl border border-line bg-canvas p-1">
          {rates.map((r) => (
            <button key={r} role="radio" aria-checked={rate === r} onClick={() => { setRate(r); void listen(r); }}
              className={clsx("min-h-11 min-w-14 rounded-xl px-3 text-base font-bold", rate === r ? "bg-accent text-white" : "text-ink-soft")}>
              {r === 1 ? "1.0×" : `${r}×`}
            </button>
          ))}
        </div>
      </div>

      {(showTargetFirst || analysis) && (
        <Card className="p-3">
          <PitchTuner
            syllables={tunerSyllables}
            model={model.curves}
            learner={analysis?.curves}
            colors={analysis?.colors}
            widths={model.durations}
            height={item.expected.length > 12 ? 200 : 240}
          />
          {!analysis && <p className="mt-2 text-sm text-ink-soft">Blue band = the {model.source === "audio" ? "model voice's" : "native target"} pitch shape. Record to see yours on top.</p>}
        </Card>
      )}

      {/* Sticky above the tab bar: with the chart above it, Record otherwise starts below
          the fold on a phone, and it is the one control every take needs (one-thumb reach). */}
      <div className="sticky bottom-24 z-10 flex items-center gap-3 rounded-3xl bg-canvas/95 py-1 backdrop-blur">
        {phase === "recording" ? (
          <Button size="lg" variant="bad" className="flex-1" onClick={() => void stop()} data-testid="stop">■ Stop</Button>
        ) : (
          <Button size="lg" className="flex-1" onClick={() => void record()} disabled={phase === "analyzing"} data-testid="record">
            {phase === "analyzing" ? "Scoring…" : mode === "overlay" ? "🎙 Shadow along" : analysis ? "🎙 Try again" : "🎙 Record"}
          </Button>
        )}
        {phase === "recording" && (
          <div className="h-12 w-4 overflow-hidden rounded-full bg-line" aria-label="Mic level" role="meter" aria-valuenow={Math.round(level * 100)} aria-valuemin={0} aria-valuemax={100}>
            <div className="w-full rounded-full bg-good transition-[height]" style={{ height: `${Math.round(level * 100)}%`, marginTop: `${100 - Math.round(level * 100)}%` }} />
          </div>
        )}
      </div>
      {mode === "overlay" && phase === "idle" && <p className="text-sm text-ink-soft">Wear headphones so the model doesn&apos;t leak into the mic.</p>}
      {error && <p role="alert" className="rounded-2xl bg-bad-tint px-4 py-3 text-bad">{error}</p>}

      {analysis && (
        <div className="space-y-3" data-testid="result">
          <div className="flex flex-wrap gap-2">
            <Chip tone={analysis.scores.tone >= 85 ? "green" : analysis.scores.tone >= 60 ? "amber" : "red"}>Tones {analysis.tones.graded ? `${analysis.scores.tone}%` : "–"}</Chip>
            {pron && <Chip tone={pron.mock ? "neutral" : pron.accuracy >= 85 ? "green" : pron.accuracy >= 60 ? "amber" : "red"}>Accuracy {Math.round(pron.accuracy)}%{pron.mock ? " (mock)" : ""}</Chip>}
            {pron && <Chip tone={pron.mock ? "neutral" : "blue"}>Fluency {Math.round(pron.fluency)}%{pron.mock ? " (mock)" : ""}</Chip>}
            <Chip tone="neutral">Range {analysis.scores.rangeSt.toFixed(1)} st</Chip>
          </div>
          <Card className="border-gold/30 bg-gold-tint p-4">
            <p className="text-sm font-bold uppercase tracking-wide text-gold">Tip</p>
            <p className="mt-1 text-lg text-ink" data-testid="tip">{analysis.tip}</p>
          </Card>
          {issues.length > 0 && (
            <ul className="space-y-2">
              {issues.map((s) => (
                <li key={s.index} className={clsx("rounded-2xl border px-4 py-3", s.verdict === "wrong" ? "border-bad/25 bg-bad-tint" : "border-warn/25 bg-warn-tint")}>
                  <span lang="zh-CN" className={clsx("zh mr-2 text-xl font-bold", s.verdict === "wrong" ? "text-bad" : "text-warn")}>{s.char}</span>
                  <span className="text-ink">{s.verdict === "close" ? "Suggestion: " : ""}{s.tip}</span>
                </li>
              ))}
            </ul>
          )}
          {allIssues.length > issues.length && <p className="text-base text-ink-soft">{allIssues.length - issues.length} more syllable{allIssues.length - issues.length === 1 ? "" : "s"} marked on the chart. Fix these three first.</p>}
          {analysis.tones.syllables.some((s) => s.verdict === "good") && issues.length > 0 && (
            <p className="text-base text-ink-soft">Right: {analysis.tones.syllables.filter((s) => s.verdict === "good").map((s) => s.char).join(" ")}</p>
          )}
          {renderExtra?.(analysis)}
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" size="sm" onClick={playMe}>▶ Me</Button>
            <Button variant="secondary" size="sm" onClick={() => void listen(slowMe ? 0.8 : rate)}>▶ Model</Button>
            <Button variant="secondary" size="sm" onClick={() => void abOnce()}>A/B</Button>
            <Button variant={looping ? "primary" : "secondary"} size="sm" onClick={() => void toggleLoop()} aria-pressed={looping}>{looping ? "■ Stop loop" : "⟲ Loop"}</Button>
            <Button variant={slowMe ? "primary" : "secondary"} size="sm" onClick={() => setSlowMe((v) => !v)} aria-pressed={slowMe}>🐢 Slow</Button>
          </div>
          <p className="text-sm text-ink-soft">
            Timing from {analysis.spanSource === "azure" ? "Azure word offsets" : "your recording's syllable beats"}; model contour from {model.source === "audio" ? "the voice clip" : "tone templates (mock mode)"}.
          </p>
        </div>
      )}
    </div>
  );
}
