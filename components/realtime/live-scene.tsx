"use client";
/**
 * A live scene (spec 6.4): Ivan talks with story characters by voice in real time.
 *
 * Live mode (OpenAI key on the server): /api/realtime/session mints an ephemeral key
 * for instructions the SERVER builds from the scene id; we connect over WebRTC
 * (lib/realtime/webrtc.ts) with push-to-talk or open mic, mute, auto-reconnect,
 * 90 s idle close and the scene's ≤ 4-minute budget (with a WRAP_UP nudge 30 s before).
 *
 * Mock mode (no key, or WebRTC/mic unavailable): the same scene as text + browser
 * speech: he speaks (SpeechRecognition) or types, /api/story/scene-turn replies in
 * character, and speak() voices the reply in the character's Azure voice.
 *
 * Both modes: hint button (simpler Chinese first, then English; count set by the
 * difficulty dial), async turn-feedback chips under each of his lines, a judge at the
 * end (goal met?), character memory updated from the transcript, and minutes recorded.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { clsx } from "clsx";
import { Button, Card, Chip, ProgressBar, haptic } from "@/components/ui/primitives";
import { ZhText } from "@/components/zh/zh-text";
import { Avatar } from "@/components/story/avatar";
import { TurnChips } from "@/components/story/turn-chips";
import { SpeakInput } from "@/components/story/speak-input";
import { StoryUpgradeReport } from "@/components/story/upgrade-report";
import { speak, stopAudio } from "@/lib/audio/speak";
import type { TurnFeedback } from "@/lib/schemas";
import type { DialSettings } from "@/lib/story/difficulty";
import type { PlayableStory, SceneInfo, SceneLine, SceneRef } from "@/lib/story/types";
import { learnerBrief } from "@/lib/story/client";
import { safeTurn } from "@/lib/story/feedback";
import { logSpokenLine } from "@/lib/progress/practice";
import { refreshLearnerModelSoon } from "@/lib/progress/learner-update";
import { getMemory, memoryContext, recordInteraction } from "@/lib/memory/store";
import { extractMemory, judgeScene, recordUsage, sceneTurn, startSession, type Judgement, type SessionResponse } from "@/lib/realtime/client";
import { RealtimeConnection, webrtcSupported, type CloseReason } from "@/lib/realtime/webrtc";
import { transcriptLines } from "@/lib/realtime/events";

export type SceneOutcome = { success: boolean; judgement: Judgement | null; transcript: SceneLine[]; turns: string[]; seconds: number; mode: "live" | "mock" };

type Line = { id: string; speaker: string; zh: string; en?: string; fb?: TurnFeedback | null; pending?: boolean; live?: boolean };
type Phase = "intro" | "connecting" | "live" | "judging" | "done" | "error";

// Clock + ids live outside the component: they're only ever used from event handlers.
const now = () => Date.now();
let seq = 0;
const uid = (p: string) => `${p}${++seq}`;

const WRAP_LEAD = 30; // seconds before the cap when the character starts wrapping up

/** Attempt ref for a scene line, so Partner Mode and Progress can group lines by scene. */
function sceneRefKey(r: SceneRef): string {
  return r.kind === "beat" ? `beat:${r.slug}/${r.chapterId}/${r.beatId}` : r.kind === "companion" ? `companion:${r.slug}:${r.characterId}` : `side_quest:${r.id}`;
}

export function LiveScene({ sceneRef, story, dial, names, memoryFor, title, showReport = false, onDone, allowLive = true }: {
  sceneRef: SceneRef;
  story?: PlayableStory; // signed local story (remix / life hook); undefined for built-in content
  dial: DialSettings;
  names: { partnerName: string; learnerName: string };
  memoryFor?: { slug: string; characterId: string; name: string };
  title?: string;
  /** Show the Upgrade Report inside (side quests, Free Talk); chapters show it at chapter end. */
  showReport?: boolean;
  allowLive?: boolean;
  onDone: (o: SceneOutcome) => void;
}) {
  const [phase, setPhase] = useState<Phase>("intro");
  const [session, setSession] = useState<SessionResponse | null>(null);
  // Signed usage tickets of live sessions still open (one per mint, reconnects included).
  // Each is settled once with its own elapsed time so the server can refund the unused
  // part of the cost it reserved at mint.
  const tickets = useRef<{ ticket: string; at: number }[]>([]);
  const settleTickets = () => {
    for (const t of tickets.current.splice(0)) recordUsage((now() - t.at) / 1000, "live", t.ticket);
  };
  // Leaving the page mid-scene still settles, so the reservation gets its refund.
  useEffect(() => () => settleTickets(), []);
  const [info, setInfo] = useState<SceneInfo | null>(null);
  const [lines, setLines] = useState<Line[]>([]);
  const [hintsUsed, setHintsUsed] = useState(0);
  const [left, setLeft] = useState(240);
  const [busy, setBusy] = useState(false);
  const [wrapped, setWrapped] = useState(false);
  const [muted, setMuted] = useState(false);
  const [ptt, setPtt] = useState(true);
  const [speaking, setSpeaking] = useState<"user" | "assistant" | null>(null);
  const [conn, setConn] = useState<"live" | "reconnecting" | null>(null);
  const [judgement, setJudgement] = useState<Judgement | null>(null);
  const [error, setError] = useState<string | null>(null);
  const rtc = useRef<RealtimeConnection | null>(null);
  const startedAt = useRef(0);
  const finishing = useRef(false);
  const linesRef = useRef<Line[]>([]);
  const nudged = useRef(false);
  const fbById = useRef<Record<string, TurnFeedback | null>>({});
  useEffect(() => { linesRef.current = lines; }, [lines]);
  const [elapsed, setElapsed] = useState(0);
  const [mode, setMode] = useState<"live" | "mock">("mock");

  const lead = info?.characters[0];
  const req = useMemo(() => ({ scene: sceneRef, story: story?.sig ? story : undefined, partnerName: /^[\p{L}\p{M} ·'-]{1,16}$/u.test(names.partnerName) ? names.partnerName : undefined }), [sceneRef, story, names.partnerName]);
  const voiceOf = (speaker: string) => {
    const c = info?.characters.find((x) => x.id === speaker) ?? lead;
    return { voice: c?.azureVoice, rate: dial.rate, lang: info?.lang ?? "zh" };
  };
  const transcript = (): SceneLine[] => linesRef.current.filter((l) => l.zh.trim()).map((l) => ({ speaker: l.speaker, zh: l.zh.slice(0, 500), en: l.en?.slice(0, 500) }));
  const situation = () => `${info?.goal.en ?? ""} · ${linesRef.current.filter((l) => l.speaker !== "you").slice(-1)[0]?.zh ?? ""}`;

  // Clean up audio and the peer connection if he leaves mid-scene.
  useEffect(() => () => { rtc.current?.close("user"); stopAudio(); }, []);

  const feedbackFor = (id: string, text: string, spoken = false) => {
    setLines((ls) => ls.map((l) => (l.id === id ? { ...l, pending: true } : l)));
    const sit = situation();
    // Every line he says is an attempt (Partner Mode rates it) and its correct
    // structures count toward fixes; nothing in a free scene is prompted, so they also
    // count as "on his own". Free Talk is its own context so Progress can tell them apart.
    const log = (fb: TurnFeedback | null) => {
      if ((info?.lang ?? "zh") === "zh") logSpokenLine({ context: sceneRef.kind === "companion" ? "free_talk" : "scene", prompt: sit, text, feedback: fb, spoken, ref: sceneRefKey(sceneRef) });
    };
    void safeTurn({ context: "scene", text: text.slice(0, 500), situation: sit.slice(0, 600), character: lead?.name, targetPatterns: info?.targetPatterns.slice(0, 8) ?? [], lang: info?.lang ?? "zh" })
      .then((fb) => { fbById.current[id] = fb; setLines((ls) => ls.map((l) => (l.id === id ? { ...l, fb, pending: false } : l))); log(fb); })
      .catch(() => { setLines((ls) => ls.map((l) => (l.id === id ? { ...l, pending: false } : l))); log(null); });
  };

  const reconnect = async () => {
    setConn("reconnecting");
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const s = await startSession({ ...req, dialRate: dial.rate });
        if (s.mode !== "live" || !rtc.current) break;
        settleTickets(); // the dropped connection's session is over
        if (s.usageTicket) tickets.current.push({ ticket: s.usageTicket, at: now() });
        const recap = linesRef.current.filter((l) => l.zh.trim()).slice(-12).map((l) => ({ role: l.speaker === "you" ? "user" as const : "assistant" as const, text: l.zh }));
        await rtc.current.reconnect(s.clientSecret, recap);
        setConn("live");
        return;
      } catch {
        await new Promise((r) => setTimeout(r, 1500));
      }
    }
    void finish("dropped");
  };

  const sendText = async (text: string, spoken = false) => {
    if (!info) return;
    const id = uid("u");
    const mine: Line = { id, speaker: "you", zh: text };
    const history = transcript();
    setLines((ls) => [...ls, mine]);
    feedbackFor(id, text, spoken);
    setBusy(true);
    try {
      const mem = memoryFor ? memoryContext(await getMemory(memoryFor.slug, memoryFor.characterId)) : undefined;
      const r = await sceneTurn({ ...req, history, text, memory: mem });
      const reply: Line = { id: uid("a"), speaker: r.speaker, zh: r.zh, en: r.en };
      setLines((ls) => [...ls, reply]);
      void speak(r.zh, voiceOf(r.speaker));
      if (r.wrapUp) setWrapped(true);
    } catch {
      setLines((ls) => [...ls, { id: uid("e"), speaker: "narrator", zh: "（对方好像没听清楚，再说一次？）", en: "(They didn't catch that. Try again?)" }]);
    } finally {
      setBusy(false);
    }
  };

  const finish = async (reason: CloseReason | "done" = "done") => {
    if (finishing.current) return;
    finishing.current = true;
    const seconds = (now() - startedAt.current) / 1000;
    rtc.current?.close("user");
    stopAudio();
    setPhase("judging");
    const t = transcript();
    settleTickets();
    let j: Judgement | null = null;
    try { j = await judgeScene({ ...req, transcript: t.length ? t : [{ speaker: "you", zh: "……" }] }); } catch { j = null; }
    setJudgement(j);
    setElapsed(seconds);
    if (memoryFor && t.some((l) => l.speaker === "you")) {
      try {
        const mem = await getMemory(memoryFor.slug, memoryFor.characterId);
        const x = await extractMemory({ characterName: memoryFor.name, transcript: t, existingFacts: mem.facts.map((f) => f.fact), success: j?.success });
        await recordInteraction(memoryFor.slug, memoryFor.characterId, { facts: x.facts, relationshipDelta: x.relationshipDelta, mood: x.mood, insights: x.insights });
      } catch { /* memory is a bonus; never block the scene end */ }
    }
    haptic(j?.success ? "good" : "bad");
    // A finished scene or Free Talk is a session: move the learner model (radar, structures).
    refreshLearnerModelSoon();
    if (reason === "idle") setError("The line went quiet for 90 seconds, so the scene closed.");
    setPhase("done");
  };

  const start = async (forceMock = false) => {
    setPhase("connecting");
    try {
      const mem = memoryFor ? memoryContext(await getMemory(memoryFor.slug, memoryFor.characterId)) : undefined;
      const learner = await learnerBrief().catch(() => undefined);
      const s = await startSession({ ...req, memory: mem, learner, dialRate: dial.rate });
      setSession(s);
      setInfo(s.info);
      setLeft(s.sceneSeconds);
      const opening: Line = { id: "open", speaker: s.info.openingLine.speaker, zh: s.info.openingLine.zh, en: s.info.openingLine.en };
      const live = s.mode === "live" && !forceMock && allowLive && webrtcSupported();
      if (s.mode === "live" && s.usageTicket) {
        // Minted live; if we fall back to text mode below, settle at 0 s right away.
        if (live) tickets.current.push({ ticket: s.usageTicket, at: now() });
        else recordUsage(0, "live", s.usageTicket);
      }
      if (live && s.mode === "live") {
        const c = new RealtimeConnection({
          onTranscript: (t) => setLines(transcriptLines(t).map((it) => ({ id: it.id, speaker: it.role === "user" ? "you" : s.info.characters[0]!.id, zh: it.text, live: !it.final, fb: fbById.current[it.id], pending: it.role === "user" && it.final && fbById.current[it.id] === undefined }))),
          onEmitted: (e) => { if (e.type === "user_final") feedbackFor(e.id, e.text, true); },
          onSpeaking: setSpeaking,
          onState: (st) => { if (st === "dropped") void reconnect(); },
          onClosed: (reason) => { if (reason !== "user") void finish(reason); },
        });
        rtc.current = c;
        await c.connect({ clientSecret: s.clientSecret, idleSeconds: s.idleSeconds, maxSeconds: Math.min(s.maxSeconds, s.sceneSeconds + 15), pushToTalk: ptt });
        // The character opens the scene in voice, from its instructions.
        c.send({ type: "response.create" });
        setConn("live");
        setMode("live");
      } else {
        setSession({ ...s, mode: "mock" } as SessionResponse);
        setLines([opening]);
        void speak(opening.zh, voiceOf(opening.speaker));
      }
      startedAt.current = now();
      setPhase("live");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't start the scene.");
      setPhase("error");
    }
  };

  // Scene clock: count down from the scene budget; nudge a wrap-up, then end.
  useEffect(() => {
    if (phase !== "live" || !session) return;
    const id = setInterval(() => {
      const l = Math.max(0, session.sceneSeconds - (now() - startedAt.current) / 1000);
      setLeft(l);
      if (l <= WRAP_LEAD && !nudged.current) {
        nudged.current = true;
        setWrapped(true);
        rtc.current?.nudge("WRAP_UP");
      }
      if (l <= 0) { clearInterval(id); void finish("cap"); }
    }, 500);
    return () => clearInterval(id);
  }, [phase, session]); // eslint-disable-line react-hooks/exhaustive-deps -- finish reads refs

  const turns = lines.filter((l) => l.speaker === "you" && l.zh.trim()).map((l) => l.zh);
  const outcome = (): SceneOutcome => ({ success: judgement?.success ?? false, judgement, transcript: transcript(), turns, seconds: elapsed, mode });
  const maxHints = Math.max(1, dial.sceneHints);
  const hints = (info?.hints ?? []).slice(0, Math.min(hintsUsed, maxHints));
  const isMock = mode === "mock";

  if (phase === "intro") {
    return (
      <Card className="space-y-3 p-4" data-testid="live-scene">
        <div className="flex items-center gap-2"><span className="text-2xl" aria-hidden>🎙️</span><h3 className="text-lg font-extrabold">{title ?? "Live scene"}</h3></div>
        <p className="text-base">Talk it through out loud. The character remembers what you say. Up to 4 minutes.</p>
        <div className="flex flex-col gap-2">
          <Button size="lg" onClick={() => void start()}>Start scene</Button>
          <Button variant="ghost" onClick={() => void start(true)}>Text mode (quiet place)</Button>
        </div>
      </Card>
    );
  }
  if (phase === "connecting") return <Card className="p-4" aria-busy="true"><p className="text-base">Setting the scene…</p><div className="mt-2 h-24 animate-pulse rounded-2xl bg-line" /></Card>;
  if (phase === "error") {
    return (
      <Card className="space-y-2 p-4">
        <p className="text-base text-bad">{error}</p>
        <Button onClick={() => { setError(null); void start(true); }}>Try text mode</Button>
        <Button variant="ghost" onClick={() => onDone({ success: false, judgement: null, transcript: [], turns: [], seconds: 0, mode: "mock" })}>Skip this scene</Button>
      </Card>
    );
  }

  return (
    <Card className="space-y-3 p-4" data-testid="live-scene">
      {info && (
        <div className="space-y-1">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">{info.characters.map((c) => <Avatar key={c.id} id={c.id} name={c.name} emoji={c.emoji} size="sm" />)}<span className="zh ml-1 font-bold">{info.title}</span></div>
            {phase === "live" && <Chip tone={left < WRAP_LEAD ? "red" : "neutral"}>{Math.floor(left / 60)}:{String(Math.floor(left % 60)).padStart(2, "0")}</Chip>}
          </div>
          {phase === "live" && <ProgressBar value={left} max={session?.sceneSeconds ?? 240} label="Scene time left" />}
          <div className="rounded-2xl bg-accent-tint p-3 text-ink">
            <div className="text-sm font-bold uppercase text-accent-ink">Goal</div>
            <ZhText text={info.goal.zh} size="sm" pinyinMode={dial.pinyin} />
            {dial.englishHints && <p className="text-base">{info.goal.en}</p>}
          </div>
          {isMock && <Chip tone="neutral">{session?.mode === "live" ? "text mode" : "practice mode · no live voice"}</Chip>}
          {conn === "reconnecting" && <Chip tone="amber">Reconnecting…</Chip>}
        </div>
      )}

      <div className="max-h-[50vh] space-y-2 overflow-y-auto" aria-live="polite">
        {lines.map((l) => {
          const you = l.speaker === "you";
          const c = info?.characters.find((x) => x.id === l.speaker);
          return (
            <div key={l.id} className={clsx("flex gap-2", you && "flex-row-reverse")}>
              {!you && c && <Avatar id={c.id} name={c.name} emoji={c.emoji} size="sm" />}
              <div className={clsx("max-w-[85%] rounded-3xl px-3 py-2", you ? "bg-accent-tint" : "border border-line bg-paper", l.live && "opacity-70")}>
                {l.zh ? <ZhText text={l.zh} size="md" pinyinMode={you ? "off" : dial.pinyin} /> : <span className="text-ink-soft">…</span>}
                {!you && !isMock ? null : !you && (
                  <button type="button" className="ml-1 min-h-11 min-w-11 text-accent-ink" onClick={() => void speak(l.zh, voiceOf(l.speaker))} aria-label="Replay">🔊</button>
                )}
                {!you && l.en && dial.englishHints && <details className="text-base text-ink-soft"><summary className="min-h-11 cursor-pointer text-sm font-semibold text-accent-ink">EN</summary>{l.en}</details>}
                {you && <TurnChips feedback={l.fb} pending={l.pending} lang={info?.lang} />}
              </div>
            </div>
          );
        })}
        {busy && <div className="h-10 w-24 animate-pulse rounded-3xl bg-line" aria-label="They are answering" />}
      </div>

      {phase === "live" && (
        <div className="space-y-2">
          {hints.map((h, k) => (
            <div key={k} className="rounded-2xl bg-gold-tint p-2 text-ink">
              💡 <ZhText text={h.zh} size="sm" pinyinMode="always" />{(k >= 1 || dial.englishHints) && <div className="text-base">{h.en}</div>}
            </div>
          ))}
          {wrapped && <p className="rounded-2xl bg-warn-tint p-2 text-base text-ink">The scene is wrapping up. Say goodbye, or end it when you’re ready.</p>}
          {isMock ? (
            <SpeakInput lang={info?.lang ?? "zh"} disabled={busy} onSubmit={(t, via) => void sendText(t, via === "voice")} />
          ) : (
            <div className="flex items-center gap-2">
              {ptt ? (
                <button type="button" aria-label="Hold to talk" data-testid="ptt"
                  onPointerDown={() => { rtc.current?.pttDown(); haptic(); }} onPointerUp={() => rtc.current?.pttUp()} onPointerLeave={() => rtc.current?.pttUp()}
                  className={clsx("min-h-16 flex-1 rounded-3xl text-lg font-bold text-white transition", speaking === "user" ? "bg-bad" : "bg-accent")}>
                  {speaking === "assistant" ? "🔊 They’re talking…" : "Hold to talk 🎤"}
                </button>
              ) : (
                <div className={clsx("grid min-h-16 flex-1 place-items-center rounded-3xl text-lg font-bold", muted ? "bg-line text-ink" : "bg-good-tint text-good")}>{muted ? "Muted" : speaking === "user" ? "Listening…" : "Open mic: just talk"}</div>
              )}
              <Button variant="secondary" onClick={() => { const m = !muted; setMuted(m); rtc.current?.setMuted(m); }} aria-pressed={muted}>{muted ? "Unmute" : "Mute"}</Button>
            </div>
          )}
          <div className="flex gap-2">
            <Button variant="secondary" className="flex-1" disabled={hintsUsed >= Math.min(maxHints, info?.hints.length ?? 0)} onClick={() => { setHintsUsed((h) => h + 1); haptic(); }}>
              Hint ({Math.max(0, Math.min(maxHints, info?.hints.length ?? 0) - hintsUsed)})
            </Button>
            {!isMock && <Button variant="ghost" onClick={() => { const p = !ptt; setPtt(p); rtc.current?.setPushToTalk(p); }}>{ptt ? "Open mic" : "Push to talk"}</Button>}
            <Button variant={wrapped ? "primary" : "ghost"} className="flex-1" onClick={() => void finish("done")} disabled={busy}>End scene</Button>
          </div>
        </div>
      )}

      {phase === "judging" && <div className="h-16 animate-pulse rounded-2xl bg-line" aria-busy="true" aria-label="Judging the scene" />}
      {phase === "done" && (
        <div className="space-y-3" data-testid="scene-result">
          {error && <p className="text-base text-warn">{error}</p>}
          {judgement ? (
            <div className={clsx("rounded-3xl p-4", judgement.success ? "bg-good-tint" : "bg-warn-tint")}>
              <div className={clsx("text-lg font-extrabold", judgement.success ? "text-good" : "text-warn")}>{judgement.success ? "Goal reached ✓" : "Not quite there"}</div>
              <p className="text-base text-ink">{judgement.summary_en}</p>
              <ul className="mt-2 space-y-1 text-base text-ink">{judgement.criteria.map((c, k) => <li key={k}>{c.met ? "✅" : "⬜"} {c.text}{c.evidence ? <span className="zh text-ink-soft"> 「{c.evidence}」</span> : null}</li>)}</ul>
              {judgement.highlight && <p className="mt-2 text-base text-ink">⭐ Best line: <span className="zh">{judgement.highlight}</span></p>}
            </div>
          ) : <p className="text-base">Scene over.</p>}
          {showReport && <StoryUpgradeReport turns={turns.map((t) => ({ text: t, situation: info?.goal.en }))} targetPatterns={info?.targetPatterns} lang={info?.lang} />}
          <Button className="w-full" size="lg" onClick={() => onDone(outcome())}>Continue ▸</Button>
        </div>
      )}
    </Card>
  );
}
