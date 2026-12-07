/**
 * FSRS re-optimize request. Fitting FSRS parameters to Ivan's own review history
 * needs the FSRS optimizer (Rust/Python); no browser/WASM build is available for
 * ts-fsrs 5 (API_NOTES "UNVERIFIED" item 3), so the button records a request in kv
 * that a later task (a script or server job) picks up, and Settings says so plainly.
 */
import { db, kvGet, kvSet } from "@/lib/local/db";

export const REOPTIMIZE_KEY = "fsrs.reoptimizeRequest";
export type ReoptimizeRequest = { requestedAt: string; reviewCount: number; status: "queued" };

/** Enough history to fit parameters meaningfully (FSRS docs suggest ~1,000 reviews). */
export const MIN_REVIEWS_FOR_OPTIMIZE = 1000;

export async function requestReoptimize(): Promise<ReoptimizeRequest> {
  const req: ReoptimizeRequest = { requestedAt: new Date().toISOString(), reviewCount: await db().reviewLogs.count(), status: "queued" };
  await kvSet(REOPTIMIZE_KEY, req);
  return req;
}

export function getReoptimizeRequest() {
  return kvGet<ReoptimizeRequest | null>(REOPTIMIZE_KEY, null);
}
