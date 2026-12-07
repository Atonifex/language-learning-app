/**
 * Pure parser for OpenAI Realtime (GA) data-channel events → an ordered transcript.
 *
 * Why this exists: user transcriptions arrive asynchronously and can complete out of
 * order (API_NOTES §1: "completions from different turns can arrive out of order;
 * key them by item_id"). If we appended text in arrival order, Ivan's second line
 * could appear above his first. Instead we record each item's position when the
 * conversation creates it (`input_audio_buffer.committed` / `conversation.item.added`
 * carry `previous_item_id`) and fill the text in later by item_id.
 *
 * Event names used (GA): conversation.item.input_audio_transcription.{delta,completed,failed},
 * response.output_audio_transcript.{delta,done}, response.done (usage),
 * input_audio_buffer.{speech_started,speech_stopped,committed}, conversation.item.{added,created}, error.
 */

export type Role = "user" | "assistant";

export type TranscriptItem = { id: string; role: Role; text: string; final: boolean; failed?: boolean };

export type TranscriptState = { order: string[]; items: Record<string, TranscriptItem> };

export type Emitted =
  | { type: "user_final"; id: string; text: string }
  | { type: "assistant_final"; id: string; text: string }
  | { type: "speech_started" }
  | { type: "speech_stopped" }
  | { type: "usage"; usage: Record<string, unknown> }
  | { type: "error"; message: string };

export const emptyTranscript = (): TranscriptState => ({ order: [], items: {} });

type Ev = { type?: string; item_id?: string; previous_item_id?: string | null; delta?: string; transcript?: string; item?: { id?: string; role?: string; type?: string }; response?: { usage?: Record<string, unknown> }; error?: { message?: string } };

/** Insert id after `prev` (or at the end when prev is unknown); no-op if already placed. */
function place(order: string[], id: string, prev?: string | null): string[] {
  if (order.includes(id)) return order;
  if (prev) {
    const i = order.indexOf(prev);
    if (i >= 0) return [...order.slice(0, i + 1), id, ...order.slice(i + 1)];
  }
  return [...order, id];
}

function upsert(s: TranscriptState, id: string, role: Role, patch: Partial<TranscriptItem>, prev?: string | null): TranscriptState {
  const cur = s.items[id] ?? { id, role, text: "", final: false };
  return { order: place(s.order, id, prev), items: { ...s.items, [id]: { ...cur, ...patch } } };
}

export function applyEvent(s: TranscriptState, raw: unknown): { state: TranscriptState; emitted: Emitted[] } {
  const e = (raw ?? {}) as Ev;
  switch (e.type) {
    case "input_audio_buffer.committed":
      if (!e.item_id) break;
      return { state: upsert(s, e.item_id, "user", {}, e.previous_item_id), emitted: [] };
    case "conversation.item.added":
    case "conversation.item.created": {
      const id = e.item?.id;
      if (!id || e.item?.type !== "message") break;
      const role: Role = e.item.role === "user" ? "user" : "assistant";
      return { state: upsert(s, id, s.items[id]?.role ?? role, {}, e.previous_item_id), emitted: [] };
    }
    case "conversation.item.input_audio_transcription.delta": {
      if (!e.item_id) break;
      const cur = s.items[e.item_id];
      if (cur?.final) break; // a late delta must not overwrite the completed text
      return { state: upsert(s, e.item_id, "user", { text: (cur?.text ?? "") + (e.delta ?? "") }), emitted: [] };
    }
    case "conversation.item.input_audio_transcription.completed": {
      if (!e.item_id) break;
      const text = (e.transcript ?? "").trim();
      return { state: upsert(s, e.item_id, "user", { text, final: true }), emitted: text ? [{ type: "user_final", id: e.item_id, text }] : [] };
    }
    case "conversation.item.input_audio_transcription.failed":
      if (!e.item_id) break;
      return { state: upsert(s, e.item_id, "user", { final: true, failed: true }), emitted: [] };
    case "response.output_audio_transcript.delta": {
      if (!e.item_id) break;
      const cur = s.items[e.item_id];
      if (cur?.final) break;
      return { state: upsert(s, e.item_id, "assistant", { text: (cur?.text ?? "") + (e.delta ?? "") }), emitted: [] };
    }
    case "response.output_audio_transcript.done": {
      if (!e.item_id) break;
      const text = (e.transcript ?? s.items[e.item_id]?.text ?? "").trim();
      return { state: upsert(s, e.item_id, "assistant", { text, final: true }), emitted: text ? [{ type: "assistant_final", id: e.item_id, text }] : [] };
    }
    case "response.done":
      return { state: s, emitted: e.response?.usage ? [{ type: "usage", usage: e.response.usage }] : [] };
    case "input_audio_buffer.speech_started":
      return { state: s, emitted: [{ type: "speech_started" }] };
    case "input_audio_buffer.speech_stopped":
      return { state: s, emitted: [{ type: "speech_stopped" }] };
    case "error":
      return { state: s, emitted: [{ type: "error", message: e.error?.message ?? "realtime error" }] };
  }
  return { state: s, emitted: [] };
}

/** Lines in conversation order, dropping empty failed items. */
export function transcriptLines(s: TranscriptState): TranscriptItem[] {
  return s.order.map((id) => s.items[id]!).filter((it) => it && (it.text.trim() || !it.final));
}
