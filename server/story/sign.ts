/**
 * Signs story content the server generated (Story Remix, Life Hooks) so the client
 * can store it locally and hand it back later for live scenes and generation.
 *
 * Why: those stories exist only on Ivan's phone, but live-scene instructions must be
 * built from content the server trusts (the audit found the old realtime route was
 * an open proxy because it accepted any prompt). An HMAC over the canonical JSON lets
 * the server accept "its own" content back and reject anything edited or invented.
 */
import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import type { PlayableStory } from "@/lib/story/types";

function secret(): string {
  // Any stable server-side secret works; fall back to a constant only in keyless dev,
  // where there is nothing to protect (every provider is a mock).
  return process.env.PRIMER_CONTENT_SECRET ?? process.env.CRON_SECRET ?? process.env.SUPABASE_SECRET_KEY ?? process.env.ANTHROPIC_API_KEY ?? "primer-dev-content-secret";
}

/** Canonical JSON: object keys sorted, so key order can't change the signature. */
export function canonical(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canonical).join(",")}]`;
  if (v && typeof v === "object") {
    return `{${Object.keys(v as Record<string, unknown>).filter((k) => (v as Record<string, unknown>)[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${canonical((v as Record<string, unknown>)[k])}`).join(",")}}`;
  }
  return JSON.stringify(v);
}

function mac(story: Omit<PlayableStory, "sig">): string {
  return createHmac("sha256", secret()).update(canonical(story)).digest("base64url");
}

export function signStory(story: PlayableStory): PlayableStory {
  const { sig: _old, ...rest } = story;
  return { ...rest, sig: mac(rest) };
}

export function verifyStory(story: PlayableStory): boolean {
  if (!story.sig) return false;
  const { sig, ...rest } = story;
  const a = Buffer.from(sig);
  const b = Buffer.from(mac(rest));
  return a.length === b.length && timingSafeEqual(a, b);
}
