/**
 * Partner invite tokens and the partner's recording queue: pure logic, unit-tested
 * in invites.test.ts. Route handlers in app/api/partner/* do the I/O.
 *
 * Token design: 32 random bytes (256 bits) as base64url, so it can't be guessed and
 * is safe in a URL. Validation is strict (exact length and alphabet) before any DB
 * lookup, and an invite is single-use: once accepted by one account, only that same
 * account can "accept" it again (idempotent refresh), nobody else.
 */
import type { Note } from "@/lib/schemas";

export const TOKEN_BYTES = 32;
export const TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;
export const INVITE_DAYS = 14;

export function newInviteToken(): string {
  const bytes = new Uint8Array(TOKEN_BYTES);
  globalThis.crypto.getRandomValues(bytes);
  return Buffer.from(bytes).toString("base64url");
}

export function isWellFormedToken(t: unknown): t is string {
  return typeof t === "string" && TOKEN_RE.test(t);
}

export type InviteRow = { token: string; learner_id: string; accepted_by: string | null; created_at?: string; expires_at: string };

export type InviteCheck =
  | { ok: true; learnerId: string; alreadyAccepted: boolean }
  | { ok: false; reason: "malformed" | "not_found" | "expired" | "used" | "self"; message: string };

const MESSAGES: Record<Exclude<InviteCheck, { ok: true }>["reason"], string> = {
  malformed: "That invite link looks incomplete. Ask for a new one.",
  not_found: "This invite doesn't exist (or was withdrawn). Ask for a new link.",
  expired: "This invite has expired. Ask for a new link.",
  used: "This invite has already been used by someone else.",
  self: "You can't be your own partner: open this link signed in with the partner's email.",
};

/** Decide whether `userId` may accept `invite` (null = no row for the token). */
export function checkInvite(token: unknown, invite: InviteRow | null, userId: string, now = new Date()): InviteCheck {
  const fail = (reason: keyof typeof MESSAGES): InviteCheck => ({ ok: false, reason, message: MESSAGES[reason] });
  if (!isWellFormedToken(token)) return fail("malformed");
  if (!invite || invite.token !== token) return fail("not_found");
  if (invite.learner_id === userId) return fail("self");
  if (invite.accepted_by && invite.accepted_by !== userId) return fail("used");
  if (!invite.accepted_by && Date.parse(invite.expires_at) < now.getTime()) return fail("expired");
  return { ok: true, learnerId: invite.learner_id, alreadyAccepted: invite.accepted_by === userId };
}

// ─── Recording queue: Ivan's most-used sentences ─────────────────────────────

export type QueueSentence = { text: string; en?: string; count: number; lastUsed: string };
type AttemptLite = { prompt?: string | null; response_text?: string | null; transcript?: string | null; created_at: string };

const HAN = /\p{Script=Han}/u;

/** Normalise for counting: drop spaces and trailing punctuation, keep the words. */
export function sentenceKey(s: string): string {
  return s.replace(/\s+/g, "").replace(/[。！？!?，,.；;~～…]+$/u, "");
}

function usable(s: string | null | undefined): s is string {
  if (!s) return false;
  const len = [...s.trim()].length;
  return HAN.test(s) && len >= 4 && len <= 40;
}

/**
 * Ivan's `n` most-used Chinese sentences: sentence notes (and their example
 * sentences) count once each, and every attempt where he said or was asked to say
 * the sentence adds one. Ties go to the most recently used. These are the lines
 * most worth having in his partner's voice.
 */
export function rankSentences(notes: Pick<Note, "kind" | "payload" | "createdAt">[], attempts: AttemptLite[], n = 30, exclude: Iterable<string> = []): QueueSentence[] {
  const skip = new Set([...exclude].map(sentenceKey));
  const map = new Map<string, QueueSentence>();
  const add = (text: string, at: string, en?: string) => {
    const t = text.trim();
    const k = sentenceKey(t);
    if (!k || skip.has(k)) return;
    const cur = map.get(k);
    if (cur) {
      cur.count++;
      if (at > cur.lastUsed) cur.lastUsed = at;
      cur.en ??= en;
    } else map.set(k, { text: t, en, count: 1, lastUsed: at });
  };
  for (const note of notes) {
    if ((note.kind === "sentence" || note.kind === "chunk") && usable(note.payload.zh)) add(note.payload.zh, note.createdAt, note.payload.en);
    for (const ex of note.payload.sentences ?? []) if (usable(ex.zh)) add(ex.zh, note.createdAt, ex.en);
  }
  for (const a of attempts) {
    for (const s of [a.response_text, a.transcript]) if (usable(s)) add(s, a.created_at);
  }
  return [...map.values()].sort((a, b) => b.count - a.count || b.lastUsed.localeCompare(a.lastUsed)).slice(0, n);
}

/** Storage paths partners may write (must match the storage policy migration). */
export function partnerAudioPath(learnerId: string, id: string): string {
  return `${learnerId}/partner/${id}.wav`;
}

export function isPartnerAudioPath(path: string, learnerId: string): boolean {
  return new RegExp(`^${learnerId}/partner/(notes/)?[A-Za-z0-9_-]{6,64}\\.wav$`).test(path);
}
