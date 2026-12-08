// Partner invite token validation and the recording-queue ranking.
import { describe, expect, it } from "vitest";
import { checkInvite, isPartnerAudioPath, isWellFormedToken, newInviteToken, rankSentences, type InviteRow } from "./invites";

const learner = "11111111-1111-1111-1111-111111111111";
const partner = "22222222-2222-2222-2222-222222222222";
const other = "33333333-3333-3333-3333-333333333333";

describe("invite tokens", () => {
  it("generates unique, URL-safe 256-bit tokens", () => {
    const a = newInviteToken();
    expect(isWellFormedToken(a)).toBe(true);
    expect(a).not.toBe(newInviteToken());
    expect(isWellFormedToken("short")).toBe(false);
    expect(isWellFormedToken(a.slice(0, 42) + "/")).toBe(false);
    expect(isWellFormedToken(undefined)).toBe(false);
  });

  const token = newInviteToken();
  const row = (o: Partial<InviteRow> = {}): InviteRow => ({ token, learner_id: learner, accepted_by: null, expires_at: "2026-12-20T00:00:00Z", ...o });
  const now = new Date("2026-12-07T00:00:00Z");

  it("accepts a fresh invite for another user", () => {
    expect(checkInvite(token, row(), partner, now)).toEqual({ ok: true, learnerId: learner, alreadyAccepted: false });
  });
  it("is idempotent for the partner who already accepted it, even after expiry", () => {
    expect(checkInvite(token, row({ accepted_by: partner, expires_at: "2026-01-01T00:00:00Z" }), partner, now)).toMatchObject({ ok: true, alreadyAccepted: true });
  });
  it("rejects malformed, unknown, expired, used and self invites", () => {
    expect(checkInvite("abc", row(), partner, now)).toMatchObject({ ok: false, reason: "malformed" });
    expect(checkInvite(token, null, partner, now)).toMatchObject({ ok: false, reason: "not_found" });
    expect(checkInvite(token, row({ token: newInviteToken() }), partner, now)).toMatchObject({ ok: false, reason: "not_found" });
    expect(checkInvite(token, row({ expires_at: "2026-12-01T00:00:00Z" }), partner, now)).toMatchObject({ ok: false, reason: "expired" });
    expect(checkInvite(token, row({ accepted_by: other }), partner, now)).toMatchObject({ ok: false, reason: "used" });
    expect(checkInvite(token, row(), learner, now)).toMatchObject({ ok: false, reason: "self" });
  });
});

describe("rankSentences", () => {
  it("ranks by use count, then recency, and skips non-Chinese or recorded lines", () => {
    const notes = [
      { kind: "sentence" as const, payload: { zh: "既然来了，就多住几天吧。", en: "Since you're here, stay a few more days.", sentences: [] }, createdAt: "2026-12-01" },
      { kind: "word" as const, payload: { zh: "放心", en: "relax", sentences: [{ zh: "你放心吧，我会准时到的。", en: "Don't worry, I'll be on time." }] }, createdAt: "2026-12-02" },
    ];
    const attempts = [
      { response_text: "既然来了，就多住几天吧", created_at: "2026-12-05" },
      { response_text: "Hello there friend", created_at: "2026-12-05" },
      { transcript: "我觉得这个主意不错。", created_at: "2026-12-06" },
      { response_text: "好", created_at: "2026-12-06" },
    ];
    const out = rankSentences(notes, attempts, 30);
    expect(out[0]).toMatchObject({ text: "既然来了，就多住几天吧。", count: 2, en: "Since you're here, stay a few more days." });
    expect(out.map((s) => s.text)).toEqual(["既然来了，就多住几天吧。", "我觉得这个主意不错。", "你放心吧，我会准时到的。"]);
    expect(rankSentences(notes, attempts, 30, ["我觉得这个主意不错"]).map((s) => s.text)).not.toContain("我觉得这个主意不错。");
    expect(rankSentences(notes, attempts, 1)).toHaveLength(1);
  });
});

describe("partner audio paths", () => {
  it("only allows the learner's partner folder", () => {
    expect(isPartnerAudioPath(`${learner}/partner/rec_abc123.wav`, learner)).toBe(true);
    expect(isPartnerAudioPath(`${learner}/partner/notes/rate_abc123.wav`, learner)).toBe(true);
    expect(isPartnerAudioPath(`${other}/partner/rec_abc123.wav`, learner)).toBe(false);
    expect(isPartnerAudioPath(`${learner}/partner/../x.wav`, learner)).toBe(false);
    expect(isPartnerAudioPath(`${learner}/tts/rec_abc123.wav`, learner)).toBe(false);
  });
});
