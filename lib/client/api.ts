/**
 * Typed fetch helpers for the browser. Responses are validated with the same zod
 * schemas the server uses, and budget/rate-limit errors become typed exceptions so
 * screens can fall back to offline activities with a clear message.
 */
import type { z } from "zod";

export class ApiError extends Error {
  constructor(public status: number, public code: string, message?: string) { super(message ?? code); }
  get isBudget() { return this.code === "budget_exceeded"; }
  get isOffline() { return this.code === "offline"; }
}

export async function postJson<S extends z.ZodType>(url: string, body: unknown, schema: S, init?: { signal?: AbortSignal }): Promise<z.output<S>> {
  let res: Response;
  try {
    res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal: init?.signal });
  } catch {
    throw new ApiError(0, "offline", "You're offline. Cached practice still works.");
  }
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) throw new ApiError(res.status, String(json.error ?? "error"), typeof json.message === "string" ? json.message : undefined);
  return schema.parse(json);
}

export async function getJson<S extends z.ZodType>(url: string, schema: S): Promise<z.output<S>> {
  let res: Response;
  try { res = await fetch(url); } catch { throw new ApiError(0, "offline"); }
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) throw new ApiError(res.status, String(json.error ?? "error"));
  return schema.parse(json);
}

/** Upload raw audio (WAV) with query params; used by pronunciation scoring. */
export async function postAudio<S extends z.ZodType>(url: string, wav: Blob, schema: S): Promise<z.output<S>> {
  let res: Response;
  try { res = await fetch(url, { method: "POST", headers: { "Content-Type": "audio/wav" }, body: wav }); } catch { throw new ApiError(0, "offline"); }
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) throw new ApiError(res.status, String(json.error ?? "error"));
  return schema.parse(json);
}
