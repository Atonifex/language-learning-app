"use client";
/**
 * One component per beat type (spec 6.3). Each renders in two modes:
 *  - active: the beat Ivan is on, interactive, ends by calling onNext(),
 *  - past:   a compact read-back so the chapter reads like a story scrolled so far.
 * All state changes go through `dispatch` (lib/story/run.ts reduceRun) and the player
 * saves the run to IndexedDB after every dispatch, so a reload resumes on the beat.
 */
import { useEffect, useRef, useState } from "react";
import { clsx } from "clsx";
import { pinyin } from "pinyin-pro";
import type { Beat, Effects } from "@/lib/schemas";
import type { StoryRun } from "@/lib/local/db";
import type { RunAction } from "@/lib/story/run";
import { evalCondition, getTurns } from "@/lib/story/run";
import type { GeneratedPassage } from "@/lib/story/types";
import { Button, Chip, haptic } from "@/components/ui/primitives";
import { MicroFeedback } from "@/components/feedback";
import { ZhText } from "@/components/zh/zh-text";
import { speak } from "@/lib/audio/speak";
import { safeJudge } from "@/lib/story/feedback";
import { addTale } from "@/lib/story/run-store";
import { generatePassages } from "@/lib/story/client";
import { logSpokenLine } from "@/lib/progress/practice";
import type { JudgeResult } from "@/lib/feedback/client";
import { GameHost, GAMES } from "@/components/games/registry";
import type { GameResult } from "@/components/games/kit";
import { LiveScene, type SceneOutcome } from "@/components/realtime/live-scene";
import { useStory } from "./story-context";
import { StoryLine } from "./line";
import { SpeakInput } from "./speak-input";
import { TurnChips } from "./turn-chips";

type Of<T extends Beat["type"]> = Extract<Beat, { type: T }>;
export type BeatProps<T extends Beat["type"]> = {
  beat: Of<T>;
  active: boolean;
  run: StoryRun;
  chapterId: string;
  dispatch: (a: RunAction) => void;
  onNext: () => void;
};

const at = () => new Date().toISOString();

function NextButton({ onClick, label = "Continue ▸" }: { onClick: () => void; label?: string }) {
  return <Button className="mt-2 w-full" size="lg" onClick={() => { haptic(); onClick(); }} data-testid="beat-next">{label}</Button>;
}

/** Meter/flag changes as small chips, so a choice visibly matters ("舅舅 trust +5"). */
function EffectChips({ effects }: { effects?: Effects }) {
  const { story, fill } = useStory();
  const meters = Object.entries(effects?.meters ?? {}).filter(([, d]) => d !== 0);
  if (!meters.length) return null;
  return (
    <div className="mt-1 flex flex-wrap gap-1.5">
      {meters.map(([id, d]) => {
        const c = story.cast.find((x) => x.id === id);
        return <Chip key={id} tone={d > 0 ? "green" : "red"}><span className="zh">{c ? fill(c.name) : id}</span> {c?.meter?.kind ?? "trust"} {d > 0 ? `+${d}` : d}</Chip>;
      })}
    </div>
  );
}

// ---- line-by-line reveal (narration, dialogue, generated) ---------------------------
function Reveal({ lines, active, onNext }: { lines: { speaker: string; zh: string; en: string; emotion?: string; keyLine?: boolean }[]; active: boolean; onNext: () => void }) {
  const [shown, setShown] = useState(1);
  const n = active ? Math.min(shown, lines.length) : lines.length;
  const endRef = useRef<HTMLDivElement>(null);
  useEffect(() => { if (active) endRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }); }, [n, active]);
  return (
    <div>
      {lines.slice(0, n).map((l, i) => <StoryLine key={i} {...l} autoPlay={active && i === n - 1} />)}
      <div ref={endRef} />
      {active && (n < lines.length
        ? <button type="button" onClick={() => { haptic(); setShown(n + 1); }} className="mt-1 min-h-12 w-full rounded-2xl border border-line bg-paper text-base font-semibold text-accent-ink" data-testid="beat-more">▸ Next line ({n}/{lines.length})</button>
        : <NextButton onClick={onNext} />)}
    </div>
  );
}

export function NarrationView({ beat, active, onNext }: BeatProps<"narration">) {
  return <Reveal lines={beat.text.map((t) => ({ speaker: "narrator", zh: t.zh, en: t.en }))} active={active} onNext={onNext} />;
}

export function DialogueView({ beat, active, onNext }: BeatProps<"dialogue">) {
  return <Reveal lines={beat.lines} active={active} onNext={onNext} />;
}

export function CliffhangerView({ beat, active, onNext }: BeatProps<"cliffhanger">) {
  const { fill, dial, story } = useStory();
  useEffect(() => { if (active) void speak(fill(beat.text[0]!.zh), { lang: story.lang, voice: "zh-CN-YunyeNeural", rate: dial.rate }); }, [active]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="my-3 rounded-3xl bg-ink p-5 text-white shadow-lg" data-testid="cliffhanger">
      <div className="mb-2 text-sm font-bold uppercase tracking-widest text-gold-tint">To be continued…</div>
      {beat.text.map((t, i) => (
        <div key={i} className="mb-2">
          <p className="zh text-xl leading-relaxed">{fill(t.zh)}</p>
          <p className="text-base italic text-line">{fill(t.en)}</p>
        </div>
      ))}
      {active && <Button className="mt-2 w-full" size="lg" variant="secondary" onClick={onNext} data-testid="beat-next">End of chapter ▸</Button>}
    </div>
  );
}

// ---- choice ------------------------------------------------------------------------
export function ChoiceView({ beat, active, run, dispatch, onNext }: BeatProps<"choice">) {
  const { fill, dial, story } = useStory();
  const [hint, setHint] = useState(false);
  const chosenId = run.choices[beat.id];
  const options = beat.options.filter((o) => evalCondition(o.requires, run));
  const chosen = beat.options.find((o) => o.id === chosenId);
  const choose = (id: string) => {
    const o = beat.options.find((x) => x.id === id)!;
    haptic("good");
    dispatch({ type: "choose", beatId: beat.id, optionId: id, effects: o.effects });
  };
  const py = (t: string) => (dial.pinyin === "always" && story.lang === "zh" ? pinyin(t) : null);
  return (
    <div className="my-3">
      <div className="rounded-2xl border-l-4 border-accent bg-accent-tint p-3 text-ink">
        {story.lang === "zh" ? <ZhText text={fill(beat.prompt.zh)} size="md" pinyinMode={dial.pinyin} /> : <span className="text-lg">{fill(beat.prompt.zh)}</span>}
        {(chosen || hint) && <p className="text-base italic text-ink-soft">{fill(beat.prompt.en)}</p>}
      </div>
      {!chosen && active && (
        <div className="mt-2 grid gap-2" role="group" aria-label="Choose">
          {options.map((o) => (
            <button key={o.id} type="button" onClick={() => choose(o.id)} data-testid="choice-option"
              className="min-h-14 rounded-2xl border-2 border-line bg-paper px-4 py-2 text-left transition hover:border-accent active:scale-[0.99]">
              <span className="zh block text-lg">{fill(o.zh)}</span>
              {py(fill(o.zh)) && <span className="block text-sm text-accent-ink">{py(fill(o.zh))}</span>}
              {hint && <span className="block text-base text-ink-soft">{fill(o.en)}</span>}
            </button>
          ))}
          {dial.englishHints && !hint && <button type="button" onClick={() => setHint(true)} className="min-h-11 text-sm font-semibold text-accent-ink">Hint: show English</button>}
          {!dial.englishHints && <p className="text-sm text-ink-soft">Native dial: English shows after you choose.</p>}
        </div>
      )}
      {chosen && (
        <div className="mt-2">
          <div className="rounded-2xl border-2 border-accent bg-paper px-4 py-2">
            <span className="zh text-lg">✓ {fill(chosen.zh)}</span>
            <span className="block text-base text-ink-soft">{fill(chosen.en)}</span>
          </div>
          {active && <EffectChips effects={chosen.effects} />}
          {chosen.response?.map((l, i) => <StoryLine key={i} {...l} autoPlay={active && i === 0} />)}
          {active && <NextButton onClick={onNext} />}
        </div>
      )}
    </div>
  );
}

// ---- speak ---------------------------------------------------------------------------
export function SpeakView({ beat, active, run, chapterId, dispatch, onNext }: BeatProps<"speak">) {
  const { fill, story, dial } = useStory();
  const [tries, setTries] = useState<{ text: string; judge: JudgeResult }[]>([]);
  const [busy, setBusy] = useState(false);
  const char = beat.character ? story.cast.find((c) => c.id === beat.character) : undefined;
  const models = beat.modelAnswers.map(fill);
  const last = tries[tries.length - 1];
  const done = !!last && (last.judge.correct || tries.length >= 2);
  const submit = async (text: string, via: "voice" | "text") => {
    setBusy(true);
    const judge = await safeJudge({ context: "scene", prompt: fill(beat.prompt.en).slice(0, 500), answer: text.slice(0, 500), accepted: models.slice(0, 10), targetPattern: beat.targetPattern, lang: story.lang });
    setTries((t) => [...t, { text, judge }]);
    dispatch({ type: "turn", turn: { text, situation: fill(beat.prompt.en).slice(0, 300), beatId: beat.id, at: at() } });
    // Attempt row (Partner Mode rates it) + structure credit for fix tracking. The
    // beat's target pattern was prompted, so it moves the fix but isn't "on his own".
    if (story.lang === "zh") logSpokenLine({ context: "scene", prompt: fill(beat.prompt.en), text, score: judge.score, accepted: judge.correct, feedback: judge.feedback, prompted: [beat.targetPattern], spoken: via === "voice", ref: `beat:${story.slug}/${chapterId}/${beat.id}` });
    setBusy(false);
  };
  const said = getTurns(run).filter((t) => t.beatId === beat.id).slice(-1)[0];
  return (
    <div className="my-3 rounded-3xl border-2 border-accent/40 bg-paper p-3">
      <div className="mb-1 flex items-center gap-2 text-sm font-bold uppercase text-accent-ink">🎤 Your line{char ? <span className="zh normal-case">→ {fill(char.name)}</span> : null}</div>
      {story.lang === "zh" ? <ZhText text={fill(beat.prompt.zh)} size="md" pinyinMode={dial.pinyin} /> : <p className="text-lg">{fill(beat.prompt.zh)}</p>}
      <p className="text-base text-ink-soft">{fill(beat.prompt.en)}</p>
      {!active && said && <div className="mt-2 rounded-2xl bg-accent-tint p-2"><ZhText text={said.text} size="md" pinyinMode="off" /></div>}
      {active && tries.map((t, i) => (
        <div key={i} className="mt-2 space-y-1">
          <div className="rounded-2xl bg-accent-tint p-2"><ZhText text={t.text} size="md" pinyinMode="off" /></div>
          <TurnChips feedback={t.judge.feedback} lang={story.lang} />
          {i === tries.length - 1 && (
            <MicroFeedback result={t.judge} answer={t.judge.feedback.recast ?? models[0]!} yourAnswer={t.text} lang={story.lang} autoPlay={!t.judge.correct} />
          )}
        </div>
      ))}
      {active && !done && (
        <>
          {last && <p className="mt-2 text-base font-semibold">Try once more, closer to the natural version:</p>}
          <SpeakInput lang={story.lang} disabled={busy} onSubmit={(t, via) => void submit(t, via)} submitLabel={busy ? "…" : "Say it"} />
          {busy && <TurnChips pending />}
        </>
      )}
      {active && done && <NextButton onClick={onNext} />}
      {active && !last && <button type="button" onClick={onNext} className="mt-1 min-h-11 text-sm text-ink-soft underline">Skip this line</button>}
    </div>
  );
}

// ---- challenge (mini-game) -----------------------------------------------------------
export function ChallengeView({ beat, active, run, dispatch, onNext }: BeatProps<"challenge">) {
  const { fill, story, names, dial } = useStory();
  const [playing, setPlaying] = useState(false);
  const [result, setResult] = useState<GameResult | null>(null);
  const meta = GAMES[beat.game];
  const done = (r: GameResult) => {
    setResult(r);
    setPlaying(false);
    if (r.passed && beat.onSuccess) dispatch({ type: "effects", effects: beat.onSuccess });
    dispatch({ type: "cache_generated", beatId: `game:${beat.id}`, content: { score: r.score, passed: r.passed } });
    for (const t of r.turns ?? []) dispatch({ type: "turn", turn: { text: t, situation: fill(beat.framing.en).slice(0, 300), beatId: beat.id, at: at() } });
  };
  const prior = run.generated[`game:${beat.id}`] as { score: number; passed: boolean } | undefined;
  return (
    <div className="my-3" data-testid="challenge">
      <div className="rounded-2xl bg-gold-tint p-3 text-ink">
        <div className="text-sm font-bold uppercase text-gold">{meta.emoji} {meta.title} · {meta.skill}</div>
        {story.lang === "zh" ? <ZhText text={fill(beat.framing.zh)} size="md" pinyinMode={dial.pinyin} /> : <p className="text-lg">{fill(beat.framing.zh)}</p>}
        <p className="text-base">{fill(beat.framing.en)}</p>
      </div>
      {!active && prior && <p className="mt-1 text-base text-ink-soft">Score: {Math.round(prior.score * 100)}%</p>}
      {active && !playing && !result && <NextButton onClick={() => setPlaying(true)} label={`Play ${meta.title} ▸`} />}
      {active && playing && <div className="mt-2"><GameHost game={beat.game} config={beat.config} names={names} lang={story.lang} flags={run.flags} dial={dial} onDone={done} /></div>}
      {active && result && (
        <>
          <p className={clsx("mt-2 rounded-2xl p-2 text-base", result.passed ? "bg-good-tint text-good" : "bg-warn-tint text-warn")}>
            <span className="text-ink">{result.passed ? "Challenge cleared." : "The story carries on, and the misses are in your cards for review."} {Math.round(result.score * 100)}%</span>
          </p>
          {result.passed && <EffectChips effects={beat.onSuccess} />}
          <NextButton onClick={onNext} />
        </>
      )}
    </div>
  );
}

// ---- Primer Tale (read-along) ----------------------------------------------------------
export function PrimerTaleView({ beat, active, onNext }: BeatProps<"primer_tale">) {
  const { story, fill, dial } = useStory();
  const tale = story.primerTales.find((t) => t.id === beat.taleId);
  const [i, setI] = useState(-1); // line being read aloud; -1 = not started
  const [auto, setAuto] = useState(false);
  const autoRef = useRef(false);
  useEffect(() => () => { autoRef.current = false; }, []);
  if (!tale) return active ? <NextButton onClick={onNext} /> : null;
  const lines = tale.lines.length ? tale.lines : [{ zh: tale.title.zh, en: tale.parallel }];
  const readFrom = async (k: number) => {
    autoRef.current = true; setAuto(true);
    for (let j = k; j < lines.length && autoRef.current; j++) {
      setI(j);
      await speak(fill(lines[j]!.zh), { lang: story.lang, voice: "zh-CN-YunyeNeural", rate: dial.rate });
    }
    autoRef.current = false; setAuto(false);
  };
  const finish = () => { void addTale(story.slug, { id: tale.id, title: tale.title }); onNext(); };
  return (
    <div className="my-3 rounded-3xl border border-gold/40 bg-gold-tint p-4 text-ink" data-testid="primer-tale">
      <div className="text-sm font-bold uppercase text-gold">📖 Primer Tale</div>
      <h3 className="zh text-xl font-extrabold">{tale.title.zh}</h3>
      <p className="text-base">{tale.title.en} · <span className="italic">{tale.source}</span></p>
      {(
        <div className="mt-2 space-y-1.5">
          {lines.map((l, k) => (
            <div key={k} className={clsx("rounded-xl px-2 py-1 transition", k === i && "bg-paper shadow-sm")}>
              {story.lang === "zh" ? <ZhText text={fill(l.zh)} size="md" pinyinMode={dial.pinyin} /> : <span className="text-lg">{fill(l.zh)}</span>}
              {(dial.englishHints || !active) && <p className="text-base italic">{fill(l.en)}</p>}
            </div>
          ))}
        </div>
      )}
      {tale.chengyu.length > 0 && <div className="mt-2 flex flex-wrap gap-1.5">{tale.chengyu.map((c) => <Chip key={c} tone="gold"><span className="zh">{c}</span></Chip>)}</div>}
      <p className="mt-2 text-base"><b>Why now:</b> {fill(tale.parallel)}</p>
      {active && (
        <div className="mt-2 flex gap-2">
          <Button variant="secondary" className="flex-1" onClick={() => (auto ? (autoRef.current = false) : void readFrom(Math.max(0, i)))}>{auto ? "⏸ Pause" : i < 0 ? "▶ Read along" : "▶ Resume"}</Button>
          <Button className="flex-1" onClick={finish} data-testid="beat-next">Keep it ▸</Button>
        </div>
      )}
    </div>
  );
}

// ---- generated -------------------------------------------------------------------------
export function GeneratedView({ beat, active, run, chapterId, dispatch, onNext }: BeatProps<"generated">) {
  const { story } = useStory();
  const cached = run.generated[beat.id] as GeneratedPassage | undefined;
  const [failed, setFailed] = useState(false);
  const asked = useRef(false);
  useEffect(() => {
    if (cached || asked.current || !active) return;
    asked.current = true; // the player usually pre-generated this already; this is the fallback
    generatePassages(story, chapterId, run)
      .then((ps) => { for (const [id, p] of Object.entries(ps)) dispatch({ type: "cache_generated", beatId: id, content: p }); if (!ps[beat.id]) setFailed(true); })
      .catch(() => setFailed(true));
  }, [cached, active]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!cached) {
    if (failed) {
      return (
        <div className="my-3 rounded-2xl border border-line bg-paper p-3">
          <p className="text-base italic text-ink-soft">{beat.brief}</p>
          {active && <NextButton onClick={onNext} />}
        </div>
      );
    }
    return <div className="my-3 space-y-2" aria-busy="true" aria-label="Writing the next scene"><div className="h-12 animate-pulse rounded-3xl bg-line" /><div className="ml-10 h-12 animate-pulse rounded-3xl bg-line" /></div>;
  }
  return (
    <div data-testid="generated">
      {/* Offline passages carry the author brief as a plot note; show only its first sentence (the rest is branch logic for the writer). */}
      {cached.note && <p className="mb-1 rounded-2xl bg-canvas p-2 text-sm text-ink-soft">✍️ {cached.note.split(/(?<=[.!?])\s/)[0]}</p>}
      <Reveal lines={cached.lines} active={active} onNext={onNext} />
    </div>
  );
}

// ---- live scene ------------------------------------------------------------------------
export function LiveSceneView({ beat, active, run, chapterId, dispatch, onNext }: BeatProps<"live_scene">) {
  const { story, names, dial, fill } = useStory();
  const lead = story.cast.find((c) => c.id === beat.characters[0]);
  const prior = run.generated[`scene:${beat.id}`] as { success: boolean; lines: number } | undefined;
  const done = (o: SceneOutcome) => {
    dispatch({ type: "effects", effects: o.success ? beat.onSuccess : beat.onFail });
    dispatch({ type: "cache_generated", beatId: `scene:${beat.id}`, content: { success: o.success, lines: o.transcript.length } });
    for (const t of o.turns) dispatch({ type: "turn", turn: { text: t.slice(0, 500), situation: fill(beat.goal.en).slice(0, 300), beatId: beat.id, at: at() } });
    onNext();
  };
  if (!active) {
    return (
      <div className="my-3 rounded-2xl border border-line bg-paper p-3 text-base">
        🎙️ Live scene: <span className="zh">{fill(beat.goal.zh)}</span>
        {prior && <Chip tone={prior.success ? "green" : "amber"} className="ml-2">{prior.success ? "goal reached" : "carried on"}</Chip>}
      </div>
    );
  }
  return (
    <div className="my-3">
      <StoryLine {...beat.openingLine} />
      <LiveScene sceneRef={{ kind: "beat", slug: story.slug, chapterId, beatId: beat.id }} story={story.sig ? story : undefined} dial={dial} names={names}
        memoryFor={lead ? { slug: story.slug, characterId: lead.id, name: fill(lead.name) } : undefined} title={fill(beat.goal.en)} onDone={done} />
    </div>
  );
}

export function BeatView(p: { beat: Beat } & Omit<BeatProps<Beat["type"]>, "beat">) {
  const b = p.beat;
  switch (b.type) {
    case "narration": return <NarrationView {...p} beat={b} />;
    case "dialogue": return <DialogueView {...p} beat={b} />;
    case "choice": return <ChoiceView {...p} beat={b} />;
    case "speak": return <SpeakView {...p} beat={b} />;
    case "challenge": return <ChallengeView {...p} beat={b} />;
    case "primer_tale": return <PrimerTaleView {...p} beat={b} />;
    case "generated": return <GeneratedView {...p} beat={b} />;
    case "cliffhanger": return <CliffhangerView {...p} beat={b} />;
    case "live_scene": return <LiveSceneView {...p} beat={b} />;
  }
}
