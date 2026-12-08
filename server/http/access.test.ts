/** Access gate: paid routes are owner-only once deployed with live keys. */
import { describe, expect, it } from "vitest";
import { decideApiAccess, isGuardedApi, isOwnerRequest, paidProvidersLive, parseOwnerEmails } from "./access";

const base = { dev: false, paidLive: true, email: "ivan@example.com", owners: ["ivan@example.com"] };

describe("access gate", () => {
  it("guards paid routes and leaves self-authenticated ones open", () => {
    for (const p of ["/api/feedback/judge", "/api/realtime/session", "/api/realtime/usage", "/api/tts", "/api/story/remix", "/api/news/today"]) expect(isGuardedApi(p)).toBe(true);
    for (const p of ["/api/status", "/api/cron/news", "/api/partner/queue", "/api/sync", "/api/define", "/story", "/api/story/list", "/api/story/content/meet-the-family"]) expect(isGuardedApi(p)).toBe(false);
    for (const p of ["/api/story/generate", "/api/story/content/x/../../generate", "/api/accent/tts-ssml"]) expect(isGuardedApi(p)).toBe(true);
  });

  it("allows the owner, rejects others, asks anonymous users to sign in", () => {
    expect(decideApiAccess({ ...base, pathname: "/api/tts" })).toBe("allow");
    expect(decideApiAccess({ ...base, pathname: "/api/tts", email: "IVAN@example.com" })).toBe("allow");
    expect(decideApiAccess({ ...base, pathname: "/api/tts", email: "x@y.z" })).toBe("forbidden");
    expect(decideApiAccess({ ...base, pathname: "/api/tts", email: null })).toBe("sign_in");
  });

  it("is open in dev and in mock mode, and fails closed without an owner list", () => {
    expect(decideApiAccess({ ...base, pathname: "/api/tts", email: null, dev: true })).toBe("allow");
    expect(decideApiAccess({ ...base, pathname: "/api/tts", email: null, paidLive: false })).toBe("allow");
    expect(decideApiAccess({ ...base, pathname: "/api/tts", owners: [] })).toBe("owner_not_configured");
  });

  it("parses env helpers", () => {
    expect(parseOwnerEmails(" A@b.c, ,d@e.f ")).toEqual(["a@b.c", "d@e.f"]);
    expect(paidProvidersLive({ ANTHROPIC_API_KEY: "k" })).toBe(true);
    expect(paidProvidersLive({ ANTHROPIC_API_KEY: "k", PRIMER_FORCE_MOCKS: "1" })).toBe(false);
    expect(paidProvidersLive({ NEXT_PUBLIC_SUPABASE_URL: "u" })).toBe(false);
    expect(isOwnerRequest({ ...base, email: null })).toBe(false);
  });
});
