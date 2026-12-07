"use client";
/**
 * <UpgradeReportView>: end-of-scene / end-of-session report (spec 6.6 layer 4).
 * Up to 3 priority cards, each: what he said → corrected → how a native says it →
 * B2 version, the why, audio for each, a "Say it" re-attempt (recorded, scored with
 * scorePronunciation and judged with judgeAnswer), plus "Add to cards". Then one
 * specific thing he did well, the register meter and the structures he used.
 *
 * "Add to cards" calls the `onMakeCards` prop, which defaults to makeCardsFromPriorities
 * (lib/feedback/cards → lib/srs/factory createNotesFromItems, deduped). Pass your own
 * callback to override, or `onMakeCards={null}` to hide the button.
 */
import { useRef, useState } from "react";
import { clsx } from "clsx";
import type { AttemptContext, PronunciationResult, UpgradePriority, UpgradeReport } from "@/lib/schemas";
import { judgeAnswer, scorePronunciation, type JudgeResult } from "@/lib/feedback/client";
import { ApiError } from "@/lib/client/api";
import { micSupported, startRecording, type RecorderHandle, type Recording } from "@/lib/audio/recorder";
import { recordSuccess } from "@/lib/feedback/error-log";
import { errorSignature } from "@/lib/feedback/signature";
import { playAnswerSound } from "@/lib/feedback/sfx";
import { normalizeZh } from "@/lib/zh/text";
import { useUi } from "@/lib/store/ui";
import { Button, Card, SectionTitle, haptic } from "@/components/ui/primitives";
import { ZhText } from "@/components/zh/zh-text";
import { AudioButton } from "./audio-button";
import { PronunciationView } from "./pronunciation-view";
import { RegisterMeter } from "./register-meter";
import { CATEGORY_LABEL } from "./labels";
import { patternLabel as defaultPatternLabel } from "@/lib/feedback/pattern-labels";
import { makeCardsFromPriorities } from "@/lib/feedback/cards";

type Step = { label: string; text: string; tone: string; strike?: boolean };

function steps(p: UpgradePriority): Step[] {
  const out: Step[] = [{ label: "You said", text: p.said, tone: "border-line bg-paper", strike: normalizeZh(p.said) !== normalizeZh(p.corrected) }];
  const seen = new Set([normalizeZh(p.said)]);
  const add = (label: string, text: string | undefined, tone: string) => {
    if (!text || seen.has(normalizeZh(text))) return;
    seen.add(normalizeZh(text));
    out.push({ label, text, tone });
  };
  add("Corrected", p.corrected, "border-good/30 bg-good-tint");
  add("Native", p.natural, "border-line bg-paper");
  add("B2 version", p.advanced, "border-gold/30 bg-gold-tint");
  return out;
}

type SayState = "idle" | "recording" | "scoring" | "done";

/** Record → score pronunciation → judge the transcript against the corrected versions. */
function SayIt({ priority, context, lang }: { priority: UpgradePriority; context: AttemptContext; lang: "zh" | "es" }) {
  const toast = useUi((s) => s.toast);
  const targets = [priority.natural || priority.corrected, priority.advanced].filter((t): t is string => !!t);
  const [target, setTarget] = useState(targets[0] ?? priority.corrected);
  const [state, setState] = useState<SayState>("idle");
  const [pron, setPron] = useState<PronunciationResult | null>(null);
  const [verdict, setVerdict] = useState<JudgeResult | null>(null);
  const handle = useRef<RecorderHandle | null>(null);

  async function score(rec: Recording) {
    setState("scoring");
    try {
      const p = await scorePronunciation(rec.wav16k, target, lang);
      setPron(p);
      const j = await judgeAnswer({ context, prompt: `Say: ${target}`, answer: p.recognizedText || "", accepted: [priority.corrected, priority.natural, priority.advanced].filter((t): t is string => !!t), lang });
      setVerdict(j);
      haptic(j.correct ? "good" : "bad");
      playAnswerSound(j.correct ? "good" : "bad");
      // A correct re-attempt is evidence the fix is sticking.
      if (j.correct) void recordSuccess(errorSignature({ category: priority.category, original: priority.said, corrected: priority.corrected, pattern_id: priority.pattern_id })).catch(() => undefined);
    } catch (err) {
      toast(err instanceof ApiError && err.message ? err.message : "Couldn't score that one. Try again.", "warn");
    } finally {
      setState("done");
    }
  }

  async function toggle() {
    if (state === "recording") {
      const h = handle.current;
      handle.current = null;
      if (h) await score(await h.stop());
      return;
    }
    if (!micSupported()) { toast("This browser can't record audio.", "warn"); return; }
    try {
      setPron(null);
      setVerdict(null);
      handle.current = await startRecording({ maxMs: 10_000, onAutoStop: (r) => { handle.current = null; void score(r); } });
      haptic();
      setState("recording");
    } catch {
      toast("Microphone permission is needed to record.", "warn");
    }
  }

  return (
    <div className="space-y-3">
      {targets.length > 1 && (
        <div className="flex gap-2" role="radiogroup" aria-label="Version to say">
          {targets.map((t, i) => (
            <button key={t} type="button" role="radio" aria-checked={t === target} onClick={() => setTarget(t)}
              className={clsx("min-h-11 flex-1 rounded-2xl border px-3 text-sm font-semibold", t === target ? "border-accent bg-accent-tint text-accent-ink" : "border-line bg-paper text-ink")}>
              {i === 0 ? "Native" : "B2 version"}
            </button>
          ))}
        </div>
      )}
      <Button variant={state === "recording" ? "bad" : "secondary"} className="w-full" onClick={toggle} disabled={state === "scoring"} aria-pressed={state === "recording"}>
        {state === "recording" ? "◼ Stop" : state === "scoring" ? "Scoring…" : "🎙 Say it"}
      </Button>
      {verdict && (
        <p className={clsx("rounded-2xl p-3 text-base", verdict.correct ? "bg-good-tint text-good" : "bg-bad-tint text-bad")}>
          {verdict.correct ? "✓ Landed it. " : "✗ Not yet. "}
          <span className="text-ink">{verdict.feedback.items[0]?.explanation_en ?? verdict.feedback.praise ?? ""}</span>
        </p>
      )}
      {pron && <PronunciationView result={pron} compact lang={lang} />}
    </div>
  );
}

function PriorityCard({ p, index, context, lang }: { p: UpgradePriority; index: number; context: AttemptContext; lang: "zh" | "es" }) {
  return (
    <Card className="space-y-3">
      <div className="flex items-center justify-between">
        <span className="text-sm font-bold uppercase tracking-wide text-ink-soft">Priority {index + 1}</span>
        <span className="rounded-full bg-canvas px-3 py-1 text-sm font-semibold text-ink">{CATEGORY_LABEL[p.category]}</span>
      </div>
      <ol className="space-y-2">
        {steps(p).map((s, i) => (
          <li key={i} className={clsx("flex items-center gap-3 rounded-2xl border p-3", s.tone)}>
            <div className="min-w-0 flex-1">
              <div className="text-sm font-semibold text-ink-soft">{s.label}</div>
              <ZhText text={s.text} size="md" className={clsx("text-ink", s.strike && "line-through decoration-bad/70 decoration-2")} />
            </div>
            {!s.strike && <AudioButton text={s.text} lang={lang} label={`Play ${s.label}`} />}
          </li>
        ))}
      </ol>
      <p className="text-base text-ink">{p.why}</p>
      <SayIt priority={p} context={context} lang={lang} />
    </Card>
  );
}

export function UpgradeReportView({ report, onMakeCards: onMakeCardsProp, context = "scene", lang = "zh", patternLabel, className }: {
  report: UpgradeReport;
  /** Create SRS notes from the priorities. Defaults to the card factory; null hides the button. */
  onMakeCards?: ((priorities: UpgradePriority[]) => unknown | Promise<unknown>) | null;
  context?: AttemptContext;
  lang?: "zh" | "es";
  /** Optional id → display label for structuresUsed (e.g. "jiranjiu" → "既然…就…"). */
  patternLabel?: (id: string) => string;
  className?: string;
}) {
  const toast = useUi((s) => s.toast);
  const onMakeCards = onMakeCardsProp === undefined ? (ps: UpgradePriority[]) => makeCardsFromPriorities(ps, lang) : onMakeCardsProp;
  const [cardsState, setCardsState] = useState<"idle" | "saving" | "done">("idle");

  async function makeCards() {
    if (!onMakeCards) return;
    setCardsState("saving");
    try {
      await onMakeCards(report.priorities);
      setCardsState("done");
      haptic("good");
      toast(`${report.priorities.length} card${report.priorities.length === 1 ? "" : "s"} added`, "good");
    } catch {
      setCardsState("idle");
      toast("Couldn't create the cards. Try again.", "bad");
    }
  }

  return (
    <section className={clsx("space-y-4", className)} aria-label="Upgrade Report">
      <p className="rounded-3xl border border-good/30 bg-good-tint p-4 text-base text-good">
        <span className="font-bold">You did well: </span>
        <span className="text-ink">{report.didWell}</span>
      </p>

      {report.priorities.length === 0 ? (
        <Card><p className="text-base text-ink">Nothing to fix this time. Every line sounded natural.</p></Card>
      ) : (
        report.priorities.map((p, i) => <PriorityCard key={i} p={p} index={i} context={context} lang={lang} />)
      )}

      {onMakeCards && report.priorities.length > 0 && (
        <Button className="w-full" variant={cardsState === "done" ? "good" : "primary"} disabled={cardsState !== "idle"} onClick={makeCards}>
          {cardsState === "done" ? "✓ Added to cards" : cardsState === "saving" ? "Adding…" : "Add to cards"}
        </Button>
      )}

      {report.register && (
        <>
          <SectionTitle>Register</SectionTitle>
          <Card><RegisterMeter meter={report.register} /></Card>
        </>
      )}

      {report.structuresUsed.length > 0 && (
        <>
          <SectionTitle>Structures you used</SectionTitle>
          <div className="flex flex-wrap gap-2">
            {report.structuresUsed.map((id) => (
              <span key={id} lang="zh-CN" className="zh rounded-full border border-gold/30 bg-gold-tint px-3 py-1 text-base font-semibold text-gold">{(patternLabel ?? defaultPatternLabel)(id)}</span>
            ))}
          </div>
        </>
      )}
    </section>
  );
}
