/**
 * Cards that came from a mistake (Upgrade Report priorities, game misses) or teach a
 * curriculum pattern carry the error-log key of the habit they fix. When Ivan gets
 * such a card right, that is a correct use of the thing he used to get wrong, so it
 * counts toward active → improving → fixed (spec 6.6 "track whether each fix sticks").
 *
 * Keys a note can carry:
 *  - `pattern:<id>` from payload.patternId (pattern cards),
 *  - `err:<key>` tags written when the note was created from a feedback item,
 *  - older Upgrade Report notes (made before the `err:` tag existed): rebuilt from the
 *    "You said: …" usage note and the category tag, best effort (unknown keys are
 *    ignored by recordSuccess, so a wrong guess costs nothing).
 */
import { FeedbackCategory, type Note } from "@/lib/schemas";
import { recordSuccess } from "./error-log";
import { errorSignature, patternKey } from "./signature";

export const ERR_TAG = "err:";

/** Error-log keys a correct answer on this note should credit (pure). */
export function successKeysForNote(note: Pick<Note, "tags" | "payload">): string[] {
  const keys = new Set<string>();
  if (note.payload.patternId) keys.add(patternKey(note.payload.patternId));
  for (const t of note.tags) if (t.startsWith(ERR_TAG) && t.length > ERR_TAG.length) keys.add(t.slice(ERR_TAG.length));
  const said = /^You said: (.+)$/s.exec(note.payload.usageNote ?? "")?.[1];
  const category = note.tags.map((t) => FeedbackCategory.safeParse(t)).find((r) => r.success)?.data;
  if (note.tags.includes("upgrade") && said && category && !note.tags.some((t) => t.startsWith(ERR_TAG))) {
    keys.add(errorSignature({ category, original: said, corrected: note.payload.zh }));
  }
  return [...keys];
}

/** Credit a correct card answer to the error log. Best effort; never throws. */
export async function recordCardSuccess(note: Pick<Note, "tags" | "payload">, now = new Date()): Promise<void> {
  try {
    for (const k of successKeysForNote(note)) await recordSuccess(k, now);
  } catch {
    // bookkeeping must never break a review
  }
}
