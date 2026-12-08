"use client";
/**
 * Sort the Pile (spec 6.1 step 3): upload → estimate → triage → done, resumable at any
 * step (state in IndexedDB via lib/pleco/import). Example sentences for kept words are
 * generated in the background in batches of 10, so triage never waits on the network.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/primitives";
import type { LexiconEntry } from "@/lib/local/db";
import { getProfile } from "@/lib/local/profile";
import { backfillExamples } from "@/lib/pleco/examples";
import { applySwipe, finishEstimate, finishTriage, importParsed, loadState, resetState, sampleWords, summary, upcoming, type SortState } from "@/lib/pleco/import";
import type { ParseResult } from "@/lib/pleco/parse";
import type { Swipe } from "@/lib/pleco/triage";
import { prefetchAudio } from "@/lib/audio/speak";
import { useUi } from "@/lib/store/ui";
import { plural } from "@/lib/format/plural";
import { DoneStep } from "./done-step";
import { EstimateStep } from "./estimate-step";
import { TriageStep } from "./triage-step";
import { UploadStep } from "./upload-step";

export function SortPile() {
  const router = useRouter();
  const toast = useUi((s) => s.toast);
  const [state, setState] = useState<SortState | null>(null);
  const [busy, setBusy] = useState(false);
  const [sample, setSample] = useState<LexiconEntry[]>([]);
  const [next, setNext] = useState<LexiconEntry[]>([]);
  const [end, setEnd] = useState<{ knownWords: number; queued: number; later: number } | null>(null);
  const [newPerDay, setNewPerDay] = useState(15);
  const keptSinceBackfill = useRef(0);

  useEffect(() => {
    void loadState().then(setState);
    void getProfile().then((p) => setNewPerDay(p.newCardsPerDay));
  }, []);

  // Load what each phase needs.
  useEffect(() => {
    if (!state) return;
    if (state.phase === "estimate") void sampleWords(state).then(setSample);
    if (state.phase === "triage") void upcoming(state, 6).then((list) => { setNext(list); void prefetchAudio(list.slice(1, 4).map((e) => e.zh)); });
    if (state.phase === "done") void summary(state).then(setEnd);
  }, [state]);

  const onImport = useCallback(async (r: ParseResult, fileName: string) => {
    setBusy(true);
    try { setState(await importParsed(r.cards, { fileName, stats: r.stats })); }
    catch { toast("Couldn't save the import. Is storage full?", "bad"); }
    finally { setBusy(false); }
  }, [toast]);

  const onEstimate = useCallback(async (answers: Record<string, boolean>) => {
    if (!state) return;
    setBusy(true);
    try { setState(await finishEstimate(state, answers)); } finally { setBusy(false); }
  }, [state]);

  const onSwipe = useCallback(async (d: Swipe) => {
    if (!state) return;
    const entry = next[0];
    if (!entry) return;
    // Optimistic: show the next card immediately, write in the background.
    setNext((n) => n.slice(1));
    const s = await applySwipe(state, entry, d);
    setState(s);
    if (d === "up" || d === "left") {
      keptSinceBackfill.current++;
      if (keptSinceBackfill.current >= 10) { keptSinceBackfill.current = 0; void backfillExamples(20); }
    }
  }, [state, next]);

  const stop = () => {
    void backfillExamples(40);
    router.push("/cards");
  };

  if (!state) return <p className="text-base text-ink-soft">Loading…</p>;

  return (
    <div className="space-y-4">
      {state.phase === "upload" && <UploadStep onImport={(r, n) => void onImport(r, n)} busy={busy} />}
      {state.phase === "estimate" && sample.length > 0 && <EstimateStep words={sample} initial={state.answers} onDone={(a) => void onEstimate(a)} busy={busy} />}
      {state.phase === "triage" && (
        <>
          <p className="rounded-2xl bg-accent-tint p-3 text-base text-accent-ink">
            Estimated: about {plural(state.estimatedKnown + state.alreadyKnown, "word")} known. {state.autoKnown.toLocaleString()} marked known, {state.later.toLocaleString()} parked for later. {state.queue.length.toLocaleString()} left to sort, most useful first.
          </p>
          <TriageStep entry={next[0]} pos={state.pos} total={state.queue.length} kept={state.counts.up + state.counts.left} onSwipe={(d) => void onSwipe(d)} onStop={stop} />
          <Button variant="secondary" className="w-full" onClick={() => void finishTriage(state).then(setState)}>I&apos;m done sorting</Button>
        </>
      )}
      {state.phase === "done" && end && (
        <DoneStep knownWords={end.knownWords} queued={end.queued} later={end.later} newPerDay={newPerDay} remaining={Math.max(0, state.queue.length - state.pos)} onContinue={() => void import("@/lib/pleco/import").then((m) => m.saveState({ ...state, phase: "triage" })).then(setState)} />
      )}
      {state.phase !== "upload" && (
        <Button variant="ghost" className="w-full text-sm" onClick={() => { if (confirm("Start over with a new file? Words you already sorted keep their status.")) void resetState().then(loadState).then(setState); }}>
          Import a different file
        </Button>
      )}
    </div>
  );
}
