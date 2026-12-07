/**
 * Mints short-lived OpenAI Realtime client secrets (GA API, see API_NOTES §1).
 * The browser only ever receives the ephemeral `ek_…` value, never OPENAI_API_KEY.
 * Instructions are built on the server from trusted story data (the client sends ids,
 * not prompts) so the endpoint can't be used as an open proxy.
 */
import "server-only";
import { env } from "../env";
import { assertBudget, recordCall } from "../ai/budget";

export type RealtimeMintArgs = {
  instructions: string;
  voice?: string;
  premium?: boolean;
  speed?: number;
};

export type RealtimeMintResult =
  | { mode: "live"; clientSecret: string; expiresAt: number; model: string; maxSeconds: number; idleSeconds: number }
  | { mode: "mock"; maxSeconds: number; idleSeconds: number };

export const SCENE_MAX_SECONDS = 15 * 60; // spec: cap at 15 minutes
export const IDLE_SECONDS = 90; // spec: auto-close after 90 s of silence

export async function mintRealtimeSecret(a: RealtimeMintArgs): Promise<RealtimeMintResult> {
  if (!env.openaiKey) return { mode: "mock", maxSeconds: SCENE_MAX_SECONDS, idleSeconds: IDLE_SECONDS };
  await assertBudget();
  const model = a.premium ? env.realtimePremiumModel : env.realtimeModel;
  const started = Date.now();
  const res = await fetch("https://api.openai.com/v1/realtime/client_secrets", {
    method: "POST",
    headers: { Authorization: `Bearer ${env.openaiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      expires_after: { anchor: "created_at", seconds: 60 }, // only limits when the call can START
      session: {
        type: "realtime",
        model,
        instructions: a.instructions,
        output_modalities: ["audio"],
        max_output_tokens: 1024,
        audio: {
          input: {
            format: { type: "audio/pcm", rate: 24000 },
            noise_reduction: { type: "near_field" },
            transcription: { model: "gpt-4o-mini-transcribe", language: "zh" },
            turn_detection: { type: "semantic_vad", eagerness: "low", create_response: true, interrupt_response: true },
          },
          output: { voice: a.voice ?? "cedar", speed: a.speed ?? 0.95 },
        },
      },
    }),
  });
  // The token itself is free; minutes are recorded by the client at hang-up via /api/realtime/usage.
  await recordCall({ route: "realtime.mint", provider: "openai", model, inputUnits: 0, outputUnits: 0, estCostUsd: 0, latencyMs: Date.now() - started, ok: res.ok });
  if (!res.ok) throw new Error(`Realtime mint failed (${res.status})`);
  const json = (await res.json()) as { value: string; expires_at: number };
  return { mode: "live", clientSecret: json.value, expiresAt: json.expires_at, model, maxSeconds: SCENE_MAX_SECONDS, idleSeconds: IDLE_SECONDS };
}
