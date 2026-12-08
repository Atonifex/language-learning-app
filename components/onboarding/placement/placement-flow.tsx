"use client";
/**
 * Step 2, Placement (spec 6.1): about five minutes, adaptive, every part skippable,
 * resumable at the exact section and answer. Order:
 *   intro → word grid → listening ×3 → reading → speaking (60 s) → read-aloud ×3 → summary
 *
 * Every answer is written to the onboarding state (kv) as it happens. Reaching the
 * summary runs `savePlacementOutcome` exactly once (learner model, first error-log
 * entries, speaking attempt, known words) and marks the step done.
 */
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button, Card, ProgressBar, haptic } from "@/components/ui/primitives";
import { getLearnerModel, getProfile } from "@/lib/local/profile";
import { savePlacementOutcome, type KnownWord } from "@/lib/placement/save";
import { narratorSummary, type NarratorSummary } from "@/lib/placement/summary";
import { gridAnswers, type GridState } from "@/lib/placement/grid";
import type { GridSummary, PlacementResults } from "@/lib/placement/learner-model";
import type { LearnerModel, Profile } from "@/lib/schemas";
import { NarratorSays } from "../narrator-says";
import { loadOnboarding, PLACEMENT_SECTIONS, setStep, skipSection, updateOnboarding, updatePlacement, type OnboardingState, type PlacementSection } from "../onboarding-state";
import { WordGrid } from "./word-grid";
import { Listening } from "./listening";
import { Reading } from "./reading";
import { Speaking } from "./speaking";
import { ReadAloud } from "./read-aloud";
import { SummaryView } from "./summary-view";
import { loadHskData } from "./use-hsk";

const PARTS: { id: PlacementSection; title: string; time: string }[] = [
  { id: "grid", title: "Word grid", time: "~90 s" },
  { id: "listening", title: "Three listening clips", time: "~60 s" },
  { id: "reading", title: "A short reading", time: "~60 s" },
  { id: "speaking", title: "Speak for a minute", time: "~90 s" },
  { id: "readaloud", title: "Read three lines aloud", time: "~45 s" },
];
const TITLE = Object.fromEntries(PARTS.map((p) => [p.id, p.title])) as Record<string, string>;

/** The real words he ticked in the grid, with pinyin and gloss, for the lexicon. */
async function tickedWords(grid?: GridState): Promise<KnownWord[]> {
  if (!grid) return [];
  const { byWord } = await loadHskData();
  return gridAnswers(grid).filter((a) => a.yes && !a.fake).map((a) => {
    const w = byWord.get(a.zh);
    return { zh: a.zh, hsk: a.level, pinyin: w?.pinyin, en: w?.en };
  });
}

export function PlacementFlow() {
  const router = useRouter();
  const [s, setS] = useState<OnboardingState | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [outcome, setOutcome] = useState<{ model: LearnerModel; summary: NarratorSummary } | null>(null);
  const finalizing = useRef(false);

  useEffect(() => {
    let alive = true;
    void (async () => {
      const [st, p] = await Promise.all([loadOnboarding(), getProfile()]);
      if (alive) { setS(st); setProfile(p); }
    })();
    return () => { alive = false; };
  }, []);

  /** Apply a transition, persist it, and re-render from what was saved. */
  const commit = useCallback(async (fn: (st: OnboardingState) => OnboardingState) => {
    const next = await updateOnboarding(fn);
    setS(next);
    return next;
  }, []);

  const results = s?.placement.results;
  // Patches are computed from the saved state, not this render's copy, so two quick
  // answers can't overwrite each other.
  const patchResults = (fn: (r: PlacementResults) => Partial<PlacementResults>) =>
    commit((st) => updatePlacement(st, { results: { ...st.placement.results, ...fn(st.placement.results) } })).then(() => undefined);
  const goTo = (section: PlacementSection) => { haptic(); window.scrollTo({ top: 0 }); void commit((st) => updatePlacement(st, { section })); };
  const next = (from: PlacementSection) => goTo(PLACEMENT_SECTIONS[PLACEMENT_SECTIONS.indexOf(from) + 1] ?? "summary");

  const saveGrid = useCallback(async (grid: GridState, summary?: GridSummary) => {
    await commit((st) => updatePlacement(st, { grid, results: summary ? { ...st.placement.results, grid: summary } : st.placement.results }));
  }, [commit]);

  // Summary: save the outcome once, then render it from the saved model.
  useEffect(() => {
    if (!s || !profile || s.placement.section !== "summary" || finalizing.current) return;
    finalizing.current = true;
    void (async () => {
      let model: LearnerModel;
      if (!s.placement.finalized) {
        ({ model } = await savePlacementOutcome(s.placement.results, { knownWords: await tickedWords(s.placement.grid) }));
        await commit((st) => setStep(updatePlacement(st, { finalized: true }), "placement", "done"));
      } else {
        model = await getLearnerModel();
      }
      setOutcome({ model, summary: narratorSummary(s.placement.results, model, profile) });
    })();
  }, [s, profile, commit]);

  if (!s || !profile || !results) return <p className="py-10 text-center text-ink-soft">Loading…</p>;
  const section = s.placement.section;
  const partIndex = PARTS.findIndex((p) => p.id === section);

  const skipAll = async () => {
    haptic();
    await commit((st) => setStep(st, "placement", "skipped"));
    router.push("/onboarding");
  };

  return (
    <div className="space-y-4" data-testid="placement" data-section={section}>
      {partIndex >= 0 && (
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <p className="text-base font-bold">Part {partIndex + 1} of {PARTS.length} · {TITLE[section]}</p>
            <Button variant="ghost" size="sm" onClick={() => void commit((st) => skipSection(st, section))} data-testid="skip-part">Skip this part</Button>
          </div>
          <ProgressBar value={partIndex} max={PARTS.length} label="Placement progress" />
        </div>
      )}

      {section === "intro" && (
        <div className="space-y-4">
          <NarratorSays pinyinMode={profile.pinyinMode}
            line={{ zh: "现在我来听听你的中文。五个小部分，大概五分钟。哪部分都可以跳过。", en: "Now let me hear your Chinese: five short parts, about five minutes. Skip any part you like." }} />
          <Card>
            <ol className="space-y-2">
              {PARTS.map((p, i) => (
                <li key={p.id} className="flex items-center justify-between text-base"><span><span className="font-bold">{i + 1}.</span> {p.title}</span><span className="text-ink-soft">{p.time}</span></li>
              ))}
            </ol>
            <p className="mt-3 text-base text-ink">It adapts as you go, so it never stays too easy or too hard for long. No mic? You can type the speaking part.</p>
          </Card>
          <Button size="lg" className="w-full" onClick={() => goTo("grid")} data-testid="placement-start">Let&apos;s go</Button>
          <Button variant="ghost" className="w-full" onClick={() => void skipAll()} data-testid="skip-placement">Skip placement (use a B1 starting point)</Button>
        </div>
      )}

      {section === "grid" && <WordGrid grid={s.placement.grid} seed={s.placement.seed} onSave={saveGrid} onNext={() => next("grid")} />}

      {section === "listening" && (
        <Listening answers={results.listening} pinyinMode={profile.pinyinMode} onNext={() => next("listening")}
          onAnswer={(a) => patchResults((r) => ({ listening: [...r.listening.filter((x) => x.id !== a.id), a] }))} />
      )}

      {section === "reading" && (
        <Reading answers={results.reading} pinyinMode={profile.pinyinMode} onNext={() => next("reading")}
          onAnswer={(a) => patchResults((r) => ({ reading: [...r.reading.filter((x) => x.id !== a.id), a] }))} />
      )}

      {section === "speaking" && (
        <Speaking result={results.speaking} partnerName={profile.partnerName} pinyinMode={profile.pinyinMode} onNext={() => next("speaking")}
          onResult={(sp) => patchResults(() => ({ speaking: sp }))} />
      )}

      {section === "readaloud" && (
        <ReadAloud results={results.accent} voice={profile.voicePrefs.modelVoice} onNext={() => next("readaloud")}
          onResult={(a) => patchResults((r) => ({ accent: [...r.accent.filter((x) => x.id !== a.id), a] }))} />
      )}

      {section === "summary" && (outcome
        ? <SummaryView summary={outcome.summary} model={outcome.model} skipped={s.placement.skipped.map((x) => TITLE[x] ?? x)} pinyinMode={profile.pinyinMode} />
        : <p className="py-10 text-center text-ink-soft">The Narrator is thinking…</p>)}
    </div>
  );
}
