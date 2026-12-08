/**
 * Typed fetch helpers for the browser. Responses are validated with the same zod
 * schemas the server uses, and budget/rate-limit errors become typed exceptions so
 * screens can fall back to offline activities with a clear message.
 */
import type { z } from "zod";
import { create } from "zustand";

export class ApiError extends Error {
  constructor(public status: number, public code: string, message?: string) { super(message ?? code); }
  get isBudget() { return this.code === "budget_exceeded"; }
  get isOffline() { return this.code === "offline"; }
  get isSignIn() { return this.status === 401 && this.code === "sign_in"; }
}

/**
 * Sign-in prompt state. Once deployed with keys, the owner gate (proxy.ts) answers
 * every AI route with 401 {error:"sign_in"} until Ivan signs in. Every helper below
 * (and raw fetches such as TTS, through `noteSignIn`) flags it here, and the app shell
 * shows ONE banner with a sign-in link instead of each screen failing quietly.
 * Dismissing hides it until the next page load (no nagging on every request).
 * Mock mode and offline never produce this 401, so they are unaffected.
 */
type SignInState = { needed: boolean; dismissed: boolean; flag: () => void; dismiss: () => void };
export const useSignInPrompt = create<SignInState>((set) => ({
  needed: false,
  dismissed: false,
  flag: () => set((s) => (s.needed ? s : { needed: true })),
  dismiss: () => set({ dismissed: true }),
}));

/** Record a 401 sign_in answer from any /api response body. */
function flagSignIn(status: number, json: Record<string, unknown>) {
  if (status === 401 && json.error === "sign_in") useSignInPrompt.getState().flag();
}

/** For callers that use fetch directly (audio, streams): check a response for the owner gate. */
export async function noteSignIn(res: Response): Promise<void> {
  if (res.status !== 401) return;
  const json = (await res.clone().json().catch(() => ({}))) as Record<string, unknown>;
  flagSignIn(res.status, json);
}

export async function postJson<S extends z.ZodType>(url: string, body: unknown, schema: S, init?: { signal?: AbortSignal }): Promise<z.output<S>> {
  let res: Response;
  try {
    res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal: init?.signal });
  } catch {
    throw new ApiError(0, "offline", "You're offline. Cached practice still works.");
  }
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  flagSignIn(res.status, json);
  if (!res.ok) throw new ApiError(res.status, String(json.error ?? "error"), typeof json.message === "string" ? json.message : undefined);
  return schema.parse(json);
}

export async function getJson<S extends z.ZodType>(url: string, schema: S): Promise<z.output<S>> {
  let res: Response;
  try { res = await fetch(url); } catch { throw new ApiError(0, "offline"); }
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  flagSignIn(res.status, json);
  if (!res.ok) throw new ApiError(res.status, String(json.error ?? "error"));
  return schema.parse(json);
}

/** Upload raw audio (WAV) with query params; used by pronunciation scoring. */
export async function postAudio<S extends z.ZodType>(url: string, wav: Blob, schema: S): Promise<z.output<S>> {
  let res: Response;
  try { res = await fetch(url, { method: "POST", headers: { "Content-Type": "audio/wav" }, body: wav }); } catch { throw new ApiError(0, "offline"); }
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  flagSignIn(res.status, json);
  if (!res.ok) throw new ApiError(res.status, String(json.error ?? "error"));
  return schema.parse(json);
}
