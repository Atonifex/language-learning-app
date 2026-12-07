/**
 * The cron route must refuse anyone without the secret (grading costs money) and,
 * with it, run the daily job; under PRIMER_FORCE_MOCKS it serves the sample stories.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { _resetNewsCache } from "@/server/news/daily";
import { GET } from "./route";

const req = (auth?: string) => new NextRequest("http://localhost/api/cron/news", { headers: auth ? { authorization: auth } : {} });

describe("GET /api/cron/news", () => {
  beforeEach(() => {
    process.env.CRON_SECRET = "test-cron-secret";
    process.env.PRIMER_FORCE_MOCKS = "1";
    _resetNewsCache();
  });
  afterEach(() => { delete process.env.CRON_SECRET; });

  it("rejects requests without the secret", async () => {
    expect((await GET(req())).status).toBe(401);
    expect((await GET(req("Bearer wrong"))).status).toBe(401);
    expect((await GET(req("test-cron-secret"))).status).toBe(401); // missing "Bearer "
  });

  it("rejects everything when no secret is configured", async () => {
    delete process.env.CRON_SECRET;
    expect((await GET(req("Bearer "))).status).toBe(401);
    expect((await GET(req("Bearer undefined"))).status).toBe(401);
  });

  it("runs the job in mock mode with the secret", async () => {
    const res = await GET(req("Bearer test-cron-secret"));
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean; mode: string; count: number; ids: string[] };
    expect(body.ok).toBe(true);
    expect(body.mode).toBe("mock");
    expect(body.count).toBe(3);
    expect(body.ids.every((id) => id.includes("sample-"))).toBe(true);
  });
});
