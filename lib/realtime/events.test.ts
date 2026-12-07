// Realtime event parsing: transcripts ordered by conversation position, not arrival.
import { describe, expect, it } from "vitest";
import { applyEvent, emptyTranscript, transcriptLines, type Emitted, type TranscriptState } from "./events";

function run(events: unknown[]): { s: TranscriptState; out: Emitted[] } {
  let s = emptyTranscript();
  const out: Emitted[] = [];
  for (const e of events) { const r = applyEvent(s, e); s = r.state; out.push(...r.emitted); }
  return { s, out };
}

describe("realtime transcript", () => {
  it("orders user lines by item position even when transcriptions complete out of order", () => {
    const { s, out } = run([
      { type: "input_audio_buffer.committed", item_id: "u1", previous_item_id: null },
      { type: "conversation.item.added", item: { id: "a1", role: "assistant", type: "message" }, previous_item_id: "u1" },
      { type: "response.output_audio_transcript.delta", item_id: "a1", delta: "你好，" },
      { type: "response.output_audio_transcript.done", item_id: "a1", transcript: "你好，来坐。" },
      { type: "input_audio_buffer.committed", item_id: "u2", previous_item_id: "a1" },
      // u2 finishes transcribing before u1:
      { type: "conversation.item.input_audio_transcription.completed", item_id: "u2", transcript: "谢谢阿姨" },
      { type: "conversation.item.input_audio_transcription.completed", item_id: "u1", transcript: "阿姨好" },
    ]);
    expect(transcriptLines(s).map((l) => `${l.role}:${l.text}`)).toEqual(["user:阿姨好", "assistant:你好，来坐。", "user:谢谢阿姨"]);
    expect(out.filter((e) => e.type === "user_final").map((e) => (e as { text: string }).text)).toEqual(["谢谢阿姨", "阿姨好"]);
  });

  it("ignores deltas that arrive after completion and drops failed empty items", () => {
    const { s } = run([
      { type: "input_audio_buffer.committed", item_id: "u1" },
      { type: "conversation.item.input_audio_transcription.completed", item_id: "u1", transcript: "好的" },
      { type: "conversation.item.input_audio_transcription.delta", item_id: "u1", delta: "多余" },
      { type: "input_audio_buffer.committed", item_id: "u2", previous_item_id: "u1" },
      { type: "conversation.item.input_audio_transcription.failed", item_id: "u2", error: {} },
    ]);
    expect(transcriptLines(s).map((l) => l.text)).toEqual(["好的"]);
  });

  it("emits usage, VAD and error events", () => {
    const { out } = run([
      { type: "input_audio_buffer.speech_started" },
      { type: "response.done", response: { usage: { total_tokens: 10 } } },
      { type: "error", error: { message: "boom" } },
      { type: "something.unknown" },
    ]);
    expect(out.map((e) => e.type)).toEqual(["speech_started", "usage", "error"]);
  });
});
