"use client";
/**
 * Tone and sound: hear the word, then pick each syllable's tone (contour buttons), or
 * say it and get scored per syllable (Azure via scorePronunciation, mock without keys).
 * Two-syllable words are the classic tone-pair drill: most tone errors live in pairs
 * (3+3 sandhi, half-third before other tones), not in isolated syllables.
 */
import { clsx } from "clsx";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/primitives";
import { scorePronunciation } from "@/lib/feedback/client";
import { startRecording, type RecorderHandle } from "@/lib/audio/recorder";
import { toneNumbers } from "@/lib/srs/answers";
import { AudioButton } from "./parts";
import type { FrontProps } from "./types";

const TONES = [
  { n: 1, mark: "ˉ", label: "1st (high, flat)" },
  { n: 2, mark: "ˊ", label: "2nd (rising)" },
  { n: 3, mark: "ˇ", label: "3rd (low, dipping)" },
  { n: 4, mark: "ˋ", label: "4th (falling)" },
  { n: 5, mark: "·", label: "neutral (light)" },
];

const NAMES: Record<number, string> = { 1: "1st", 2: "2nd", 3: "3rd", 4: "4th", 5: "neutral" };

export function ToneCard({ item, startedAt, answered, onAnswer }: FrontProps) {
  const p = item.note.payload;
  const chars = useMemo(() => [...p.zh].filter((c) => /\p{Script=Han}/u.test(c)), [p.zh]);
  const expected = useMemo(() => toneNumbers(p.zh), [p.zh]);
  const [picks, setPicks] = useState<(number | undefined)[]>(() => chars.map(() => undefined));
  const [mode, setMode] = useState<"pick" | "say">("pick");
  const [rec, setRec] = useState<RecorderHandle | null>(null);
  const [busy, setBusy] = useState(false);
  const [sayError, setSayError] = useState<string>();

  const check = () => {
    const wrong = expected.map((t, i) => (picks[i] === t ? null : i)).filter((x): x is number => x !== null);
    const correct = wrong.length === 0;
    const why = correct
      ? `${chars.join("")}: ${expected.map((t) => NAMES[t]).join(" + ")}.`
      : wrong.map((i) => `${chars[i]} is ${NAMES[expected[i]!]}, not ${NAMES[picks[i] ?? 0] ?? "blank"}`).join("; ") + (expected[0] === 3 && expected[1] && expected[1] !== 3 ? ". Tip: a 3rd tone before another tone stays low (half-third)." : ".");
    onAnswer({ correct, responseMs: Date.now() - startedAt, expected: p.zh, expectedEn: `${p.pinyin ?? ""} · ${p.en}`, why });
  };

  const toggleRecord = async () => {
    setSayError(undefined);
    if (!rec) {
      try { setRec(await startRecording({ maxMs: 4000 })); } catch { setSayError("Microphone not available. Pick the tones instead."); setMode("pick"); }
      return;
    }
    setBusy(true);
    try {
      const r = await rec.stop();
      setRec(null);
      const res = await scorePronunciation(r.wav16k, p.zh);
      const weak = res.syllables.filter((s) => s.accuracy < 70);
      const correct = res.overall >= 70;
      onAnswer({
        correct, score: res.overall / 100, responseMs: Date.now() - startedAt, expected: p.zh, expectedEn: `${p.pinyin ?? ""} · ${p.en}`,
        why: `${Math.round(res.overall)}/100. ${weak.length ? `Work on ${weak.map((s) => `${s.char} (${s.pinyin})`).join(", ")}. ` : ""}${res.tip}`,
      });
    } catch {
      setSayError("Couldn't score that recording. Pick the tones instead.");
      setMode("pick");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col items-center gap-3 py-2">
        <AudioButton text={p.zh} size="lg" autoPlay />
        <span lang="zh-CN" className="zh text-4xl text-ink">{p.zh}</span>
        {answered && <span className="text-lg text-ink-soft">{p.pinyin}</span>}
      </div>
      {mode === "pick" ? (
        <>
          {chars.map((c, i) => (
            <div key={i} className="flex items-center gap-2">
              <span lang="zh-CN" className="zh w-10 text-center text-2xl">{c}</span>
              <div className="grid flex-1 grid-cols-5 gap-1.5" role="radiogroup" aria-label={`Tone of ${c}`}>
                {TONES.map((t) => {
                  const sel = picks[i] === t.n;
                  const right = answered && expected[i] === t.n;
                  return (
                    <button
                      key={t.n}
                      type="button"
                      role="radio"
                      aria-checked={sel}
                      aria-label={t.label}
                      disabled={answered}
                      onClick={() => setPicks((ps) => ps.map((x, j) => (j === i ? t.n : x)))}
                      className={clsx("min-h-12 rounded-xl border-2 text-2xl font-bold", right ? "border-good bg-good-tint text-good" : sel ? (answered ? "border-bad bg-bad-tint text-bad" : "border-accent bg-accent-tint text-accent-ink") : "border-line bg-paper text-ink")}
                    >
                      {t.mark}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
          {!answered && <Button className="w-full" disabled={picks.some((x) => x === undefined)} onClick={check}>Check tones</Button>}
        </>
      ) : (
        <div className="flex flex-col items-center gap-2">
          <Button size="lg" variant={rec ? "bad" : "primary"} disabled={busy || answered} onClick={() => void toggleRecord()}>
            {busy ? "Scoring…" : rec ? "■ Stop" : "🎤 Say it"}
          </Button>
        </div>
      )}
      {sayError && <p className="text-base text-bad">{sayError}</p>}
      {!answered && (
        <Button variant="ghost" className="w-full" onClick={() => setMode((m) => (m === "pick" ? "say" : "pick"))}>
          {mode === "pick" ? "Say it and get scored instead" : "Pick the tones instead"}
        </Button>
      )}
    </div>
  );
}
