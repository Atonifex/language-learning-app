"use client";
/**
 * Directions Dash: hear each spoken direction and move on the little map
 * (straight / left / right / turn back / you're there). Listening first: the text is
 * hidden until he has moved, then shown with the key words that told him where to go.
 */
import { useEffect, useMemo, useState } from "react";
import { clsx } from "clsx";
import { Button } from "@/components/ui/primitives";
import { ZhText } from "@/components/zh/zh-text";
import { speak } from "@/lib/audio/speak";
import { GameShell, ResultCard, arr, finish, str, useAnswerFeedback, useCountdown, type GameProps, type GameResult, type MissedItem } from "./kit";
import { directionAction, type DirAction } from "./logic";

const DEFAULT = ["出了地铁站，一直往前走", "到第二个路口往右拐", "过了银行，再往左拐", "走五十米，饭店就在你的左手边"];
const ACTIONS: { a: DirAction; icon: string; label: string; key: string }[] = [
  { a: "straight", icon: "⬆️", label: "Straight on", key: "一直走 / 往前" },
  { a: "left", icon: "⬅️", label: "Turn left", key: "往左拐 / 左转" },
  { a: "right", icon: "➡️", label: "Turn right", key: "往右拐 / 右转" },
  { a: "back", icon: "↩️", label: "Turn back", key: "掉头 / 往回" },
  { a: "arrive", icon: "📍", label: "You're there", key: "就在 / 到了" },
];
const DIRS = [[0, -1], [1, 0], [0, 1], [-1, 0]] as const; // N E S W

export default function DirectionsDash({ config, onDone, lang, dial }: GameProps) {
  const steps = useMemo(() => { const x = arr<string>(config.instructions).filter((s) => typeof s === "string"); return x.length ? x : DEFAULT; }, [config.instructions]);
  const [i, setI] = useState(0);
  const [picked, setPicked] = useState<DirAction | null>(null);
  const [path, setPath] = useState<[number, number][]>([[2, 5]]);
  const [heading, setHeading] = useState(0);
  const [correct, setCorrect] = useState(0);
  const [missed, setMissed] = useState<MissedItem[]>([]);
  const [result, setResult] = useState<GameResult | null>(null);
  const { answer, streak } = useAnswerFeedback();
  const want = directionAction(steps[i] ?? "");
  const play = () => void speak(steps[i] ?? "", { rate: dial?.rate ?? 1, lang });
  useEffect(() => { play(); }, [i]); // eslint-disable-line react-hooks/exhaustive-deps
  const end = (c = correct, m = missed) => setResult(finish({ game: "directions_dash", score: c / steps.length, correct: c, total: steps.length, missed: m, summary: str(config.goal) ? `Goal: ${str(config.goal)}` : undefined }));
  const left = useCountdown(90, !result, () => end());

  if (result) return <GameShell title="Directions Dash" emoji="🧭"><ResultCard result={result} onContinue={() => onDone(result)} lang={lang} /></GameShell>;

  const move = (a: DirAction) => {
    if (picked) return;
    setPicked(a);
    const ok = a === want;
    answer(ok);
    if (ok) setCorrect((c) => c + 1);
    else setMissed((m) => [...m, { zh: steps[i]!, given: ACTIONS.find((x) => x.a === a)?.label, why: `Listen for ${ACTIONS.find((x) => x.a === want)?.key}: it meant "${ACTIONS.find((x) => x.a === want)?.label}".` }]);
    // Draw the move he should have made, so the map always shows the real route.
    const h = want === "left" ? (heading + 3) % 4 : want === "right" ? (heading + 1) % 4 : want === "back" ? (heading + 2) % 4 : heading;
    setHeading(h);
    if (want !== "arrive") setPath((p) => { const [x, y] = p[p.length - 1]!; const [dx, dy] = DIRS[h]!; return [...p, [Math.max(0, Math.min(4, x + dx)), Math.max(0, Math.min(5, y + dy))]]; });
  };
  const next = () => { if (i + 1 >= steps.length) { end(); return; } setI(i + 1); setPicked(null); };
  const pts = path.map(([x, y]) => `${x * 40 + 20},${y * 40 + 20}`).join(" ");
  const [hx, hy] = path[path.length - 1]!;

  return (
    <GameShell title="Directions Dash" emoji="🧭" seconds={90} secondsLeft={left} streak={streak} score={`${i + 1}/${steps.length}`}>
      {str(config.goal) && <p className="text-base"><span className="text-ink-soft">Goal: </span><span className="zh">{str(config.goal)}</span></p>}
      <svg viewBox="0 0 200 240" className="mx-auto h-48 w-auto rounded-2xl bg-paper" role="img" aria-label="Map of your route">
        {[0, 1, 2, 3, 4].map((x) => <line key={`v${x}`} x1={x * 40 + 20} y1={0} x2={x * 40 + 20} y2={240} stroke="currentColor" className="text-line" strokeWidth={10} />)}
        {[0, 1, 2, 3, 4, 5].map((y) => <line key={`h${y}`} x1={0} y1={y * 40 + 20} x2={200} y2={y * 40 + 20} stroke="currentColor" className="text-line" strokeWidth={10} />)}
        <polyline points={pts} fill="none" stroke="currentColor" className="text-accent" strokeWidth={5} strokeLinecap="round" strokeLinejoin="round" />
        <circle cx={hx * 40 + 20} cy={hy * 40 + 20} r={9} className="fill-accent" />
      </svg>
      <div className="flex justify-center"><Button variant="secondary" onClick={play}>🔊 Hear direction {i + 1}</Button></div>
      <div className="grid grid-cols-3 gap-2">
        {ACTIONS.map((x) => (
          <button key={x.a} type="button" onClick={() => move(x.a)} disabled={!!picked} aria-label={x.label}
            className={clsx("min-h-14 rounded-2xl border text-base font-semibold", !picked ? "border-line bg-paper" : x.a === want ? "border-good bg-good-tint text-good" : x.a === picked ? "border-bad bg-bad-tint text-bad" : "border-line bg-paper text-ink-soft")}>
            <span className="block text-2xl" aria-hidden>{x.icon}</span>{x.label}
          </button>
        ))}
      </div>
      {picked && (
        <div className={clsx("rounded-2xl p-3", picked === want ? "bg-good-tint text-good" : "bg-bad-tint text-bad")} role="status">
          <ZhText text={steps[i]!} size="md" className="text-ink" />
          <p className="text-base text-ink">Key words: <span className="zh">{ACTIONS.find((x) => x.a === want)?.key}</span></p>
          <Button className="mt-2 w-full" onClick={next}>{i + 1 >= steps.length ? "See results" : "Next ▸"}</Button>
        </div>
      )}
    </GameShell>
  );
}
