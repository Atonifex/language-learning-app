"use client";
/**
 * Debate Corner: argue a position for 60 seconds; scored on coherence (reasons and a
 * conclusion), connectors (一方面…另一方面…, 毕竟…) and complexity (length, patterns).
 */
import { useEffect, useState } from "react";
import { Chip } from "@/components/ui/primitives";
import { fetchPatterns, type PatternInfo } from "@/lib/story/client";
import { hasPattern } from "@/lib/story/patterns";
import { arr, num, str, type GameProps } from "./kit";
import { connectorsUsed, hanLength } from "./logic";
import { TimedTalk } from "./timed-talk";

const DEFAULT_CONNECTORS = ["一方面…另一方面…", "毕竟", "与其…不如…", "之所以…是因为…", "首先…其次…", "总之"];

export default function DebateCorner({ config, onDone, lang }: GameProps) {
  const prompt = str(config.prompt, "在家工作比去办公室上班好。你同意吗？");
  const position = str(config.position);
  const conns = arr<string>(config.suggestedConnectors).filter((c) => typeof c === "string");
  const connectors = conns.length ? conns : DEFAULT_CONNECTORS;
  // B2 patterns used anywhere in the speech count towards complexity.
  const [patterns, setPatterns] = useState<PatternInfo[]>([]);
  useEffect(() => { void fetchPatterns().then((m) => setPatterns(Object.values(m))).catch(() => undefined); }, []);
  return (
    <TimedTalk game="debate_corner" title="Debate Corner" emoji="🎤" seconds={num(config.seconds, 60)} prompt={prompt} lang={lang} onDone={onDone}
      situation={`Debate: ${prompt}${position ? ` (argue ${position})` : ""}`}
      helper={<div className="space-y-1">{position && <p className="text-base">Argue: <b>{position === "for" ? "for 支持" : position === "against" ? "against 反对" : position}</b></p>}<div className="flex flex-wrap gap-1.5">{connectors.map((c) => <Chip key={c} tone="blue"><span className="zh">{c}</span></Chip>)}</div></div>}
      rubric={(text) => {
        const used = connectorsUsed(text, [...connectors, "因为", "所以", "但是", "而且"]);
        const reasons = (text.match(/因为|毕竟|首先|其次|另外|而且|一方面|另一方面/g) ?? []).length;
        const conclusion = /(所以|总之|总的来说|因此|我觉得|我认为)/.test(text);
        const len = hanLength(text);
        const pats = patterns.filter((p) => hasPattern(text, p)).map((p) => p.pattern);
        const coherence = Math.min(1, reasons / 2) * 0.7 + (conclusion ? 0.3 : 0);
        const conn = Math.min(1, used.filter((u) => connectors.includes(u)).length / 2);
        const complexity = Math.min(1, len / 60) * 0.7 + Math.min(1, pats.length / 2) * 0.3;
        const score = coherence * 0.4 + conn * 0.3 + complexity * 0.3;
        const missed = conn < 0.5 ? [{ zh: "一方面…另一方面…", why: "Connectors make an argument easy to follow: try 一方面… 另一方面… or 毕竟… for your strongest reason." }] : [];
        return { score, missed, live: used, summary: `Reasons ${reasons} · connectors ${used.length} · ${len} characters${pats.length ? ` · patterns: ${pats.join(", ")}` : ""}${conclusion ? " · clear conclusion" : " · add a conclusion (所以/总之)"}.` };
      }} />
  );
}
