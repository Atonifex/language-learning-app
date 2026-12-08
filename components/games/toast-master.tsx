"use client";
/**
 * Toast Master: deliver a banquet toast (敬酒) with the right formulas. Rated on
 * content (the must-say formulas, nice-to-haves, length) and delivery (the Feedback
 * Engine's turn verdict). The model toast is shown after, never before: he composes first.
 */
import { useState } from "react";
import { clsx } from "clsx";
import { Button, Chip } from "@/components/ui/primitives";
import { ZhText } from "@/components/zh/zh-text";
import { TurnChips } from "@/components/story/turn-chips";
import { SpeakInput } from "@/components/story/speak-input";
import { speak } from "@/lib/audio/speak";
import { safeTurn } from "@/lib/story/feedback";
import type { TurnFeedback } from "@/lib/schemas";
import { GameShell, ResultCard, arr, finish, num, str, useCountdown, type GameProps, type GameResult } from "./kit";
import { containsLoose, hanLength } from "./logic";

const anyOf = (text: string, phrase: string) => phrase.split(/\s*\/\s*/).some((p) => containsLoose(text, p));

export default function ToastMaster({ config, onDone, flags, lang, dial }: GameProps) {
  const must = arr<string>(config.mustInclude).filter((x) => typeof x === "string");
  const nice = arr<string>(config.niceToHave).filter((x) => typeof x === "string");
  const tips = arr<string>(config.tips).filter((x) => typeof x === "string");
  const seconds = num(config.maxSeconds, 60);
  const style = str(config.styleFromFlag) && flags ? str(flags[str(config.styleFromFlag)]) : "";
  const model = str(config.model, must.length ? `各位，我敬大家一杯。${must.join("，")}！我先干为敬！` : "");
  const [lines, setLines] = useState<string[]>([]);
  const [fb, setFb] = useState<TurnFeedback | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<GameResult | null>(null);
  const text = lines.join("");

  const rate = async () => {
    setBusy(true);
    const f = text ? await safeTurn({ context: "game", text, situation: `Banquet toast: ${str(config.occasion)}; audience: ${str(config.audience, "guests")}`, lang }) : null;
    setFb(f);
    setBusy(false);
    const hit = must.filter((m) => anyOf(text, m));
    const niceHit = nice.filter((m) => anyOf(text, m));
    const content = (must.length ? hit.length / must.length : 1) * 0.6 + (nice.length ? niceHit.length / nice.length : 1) * 0.15 + Math.min(1, hanLength(text) / 30) * 0.25;
    const delivery = !f ? 0 : f.verdict === "green" ? 1 : f.verdict === "amber" ? 0.7 : 0.3;
    const missed = must.filter((m) => !anyOf(text, m)).map((m) => ({ zh: m.split(/\s*\/\s*/)[0]!, why: "A toast here needs this formula: guests listen for it.", given: text.slice(0, 60) }));
    setResult(finish({ game: "toast_master", score: content * 0.75 + delivery * 0.25, correct: hit.length, total: must.length, missed, turns: lines, summary: `Formulas: ${hit.length}/${must.length}${nice.length ? ` · extras ${niceHit.length}/${nice.length}` : ""} · ${hanLength(text)} characters.` }));
  };
  const left = useCountdown(seconds, !result && !busy, () => void rate());

  if (result) {
    return (
      <GameShell title="Toast Master" emoji="🥂">
        <ResultCard result={result} onContinue={() => onDone(result)} lang={lang} extra={
          <div className="space-y-2">
            {fb && <TurnChips feedback={fb} lang={lang} />}
            {model && (
              <div className="rounded-2xl border border-line p-3">
                <div className="text-sm font-bold text-ink-soft">A native-style toast</div>
                <div className="flex items-start gap-2"><ZhText text={model} size="md" /><Button size="sm" variant="ghost" onClick={() => void speak(model, { rate: dial?.rate, lang })} aria-label="Play">🔊</Button></div>
              </div>
            )}
          </div>
        } />
      </GameShell>
    );
  }
  return (
    <GameShell title="Toast Master" emoji="🥂" seconds={seconds} secondsLeft={left}>
      <div className="rounded-2xl bg-gold-tint p-3 text-ink">
        <div className="font-bold">{str(config.occasion, "Banquet")}</div>
        {str(config.audience) && <div className="text-base">Audience: {str(config.audience)}</div>}
        {style && <div className="text-base">Your style: {style}</div>}
      </div>
      <div className="flex flex-wrap gap-1.5">
        {must.map((m) => <Chip key={m} tone={anyOf(text, m) ? "green" : "amber"}><span className="zh">{anyOf(text, m) ? "✓ " : ""}{m}</span></Chip>)}
        {nice.map((m) => <Chip key={m} tone={anyOf(text, m) ? "green" : "neutral"}><span className="zh">{m}</span></Chip>)}
      </div>
      {tips.length > 0 && dial?.englishHints !== false && <ul className="text-base text-ink-soft">{tips.map((t) => <li key={t}>• {t}</li>)}</ul>}
      {lines.length > 0 && <div className={clsx("rounded-2xl border border-line p-3")}>{lines.map((l, i) => <ZhText key={i} text={l} size="md" />)}</div>}
      <SpeakInput lang={lang} disabled={busy} onSubmit={(t) => setLines((ls) => [...ls, t])} submitLabel="Add" placeholder="Raise your glass… 说你的祝酒词" />
      <Button className="w-full" size="lg" disabled={!lines.length || busy} onClick={() => void rate()}>{busy ? "Rating…" : "Cheers! 干杯 🥂"}</Button>
    </GameShell>
  );
}
