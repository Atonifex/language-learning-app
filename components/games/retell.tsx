"use client";
/**
 * Retell: retell the chapter (or a prompt) in 45 seconds; scored on content (did he
 * cover the beats the prompt asks for) and structure (sequence words: 先…然后…最后).
 */
import { num, str, arr, type GameProps } from "./kit";
import { containsLoose, hanLength, SEQUENCE_WORDS } from "./logic";
import { TimedTalk } from "./timed-talk";

export default function Retell({ config, onDone, lang }: GameProps) {
  const prompt = str(config.prompt, "讲讲你上个周末做了什么，从早到晚。");
  const keyPoints = arr<string>(config.keyPoints).filter((k) => typeof k === "string");
  return (
    <TimedTalk game="retell" title="Retell" emoji="📖" seconds={num(config.seconds, 45)} prompt={prompt} lang={lang} onDone={onDone}
      situation={`Retelling: ${prompt}`}
      helper={<p className="text-base text-ink-soft">Use sequence words: <span className="zh">先… 然后… 后来… 最后…</span></p>}
      rubric={(text) => {
        const seq = SEQUENCE_WORDS.filter((w) => text.includes(w));
        const len = hanLength(text);
        // Prompts list what to cover with 、 / ， ("怎么去的、看见了什么、…"); count how many parts he touched.
        const asks = prompt.replace(/^.*?[：:]/, "").split(/[、，,；;？?。]/).map((s) => s.trim()).filter((s) => s.length >= 2);
        const covered = keyPoints.length ? keyPoints.filter((k) => containsLoose(text, k)).length / keyPoints.length : Math.min(1, len / Math.max(30, asks.length * 12));
        const structure = Math.min(1, seq.length / 3);
        const score = covered * 0.6 + structure * 0.4;
        const missed = seq.length < 2 ? [{ zh: "先…然后…最后…", why: "A retelling needs a spine: 先 (first), 然后 (then), 最后 (finally) carry the listener through." }] : [];
        return { score, missed, live: seq, summary: `${len} characters · sequence words: ${seq.join("、") || "none"}.` };
      }} />
  );
}
