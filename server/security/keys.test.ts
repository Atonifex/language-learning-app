/** Signed tokens and realtime billing bounds (security audit H1/H2/L5). */
import { describe, expect, it } from "vitest";
import { signToken, verifyToken } from "./keys";
import { billableSeconds, type UsageTicket } from "@/server/realtime/openai";
import { audioPathAllowed } from "@/app/api/partner/_lib/context";

describe("signed tokens", () => {
  it("round-trips and rejects tampering or another purpose", () => {
    const t = signToken("realtime-usage", { id: "a", n: 1 });
    expect(verifyToken<{ id: string }>("realtime-usage", t)?.id).toBe("a");
    expect(verifyToken("story", t)).toBeNull();
    const [body, mac] = t.split(".");
    const forged = Buffer.from(JSON.stringify({ id: "a", n: 999 })).toString("base64url");
    expect(verifyToken("realtime-usage", `${forged}.${mac}`)).toBeNull();
    expect(verifyToken("realtime-usage", `${body}.x`)).toBeNull();
  });
});

describe("billableSeconds", () => {
  const t: UsageTicket = { id: "x", model: "gpt-realtime-2.1-mini", mintedAt: 1_000_000, reservedUsd: 0.75, maxSeconds: 900 };
  it("never bills more than elapsed time or the cap", () => {
    expect(billableSeconds(t, 3600, 1_000_000 + 60_000)).toBeCloseTo(65); // elapsed + 5 s slack
    expect(billableSeconds(t, 30, 1_000_000 + 60_000)).toBe(30);
    expect(billableSeconds(t, 3600, 1_000_000 + 3_600_000)).toBe(900);
    expect(billableSeconds(t, -5, 1_000_000 + 1000)).toBe(0);
  });
});

describe("audioPathAllowed", () => {
  const me = "11111111-1111-1111-1111-111111111111";
  it("only signs paths inside the owner's folder and section", () => {
    expect(audioPathAllowed(`${me}/partner/a.wav`, me, ["partner"])).toBe(true);
    expect(audioPathAllowed(`${me}/partner/notes/a.wav`, me, ["partner"])).toBe(true);
    expect(audioPathAllowed(`22222222-2222-2222-2222-222222222222/partner/a.wav`, me, ["partner"])).toBe(false);
    expect(audioPathAllowed(`${me}/private/a.wav`, me, ["partner"])).toBe(false);
    expect(audioPathAllowed(`${me}/partner/../../x.wav`, me)).toBe(false);
    expect(audioPathAllowed(`/${me}/partner/a.wav`, me)).toBe(false);
    // Bypasses found in the second pass: encoded dots and backslashes get normalised
    // by the storage client after the check, so they must never pass.
    expect(audioPathAllowed(`${me}/partner/%2e%2e/%2e%2e/22222222-2222-2222-2222-222222222222/accent-check/a.wav`, me)).toBe(false);
    expect(audioPathAllowed(`${me}/partner\\..\\..\\x/a.wav`, me)).toBe(false);
    expect(audioPathAllowed(`${me}/partner/./a.wav`, me)).toBe(false);
    expect(audioPathAllowed(`${me}/accent-check/2026-W49/p1.wav`, me, ["accent-check"])).toBe(true);
  });
});
