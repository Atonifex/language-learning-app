/** The owner gate's 401 sign_in raises the app-wide sign-in prompt; other errors don't. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { ApiError, getJson, noteSignIn, postJson, useSignInPrompt } from "./api";

const reply = (status: number, body: unknown) => vi.fn(async () => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } }));

describe("sign-in prompt", () => {
  beforeEach(() => useSignInPrompt.setState({ needed: false, dismissed: false }));
  afterEach(() => vi.unstubAllGlobals());

  it("flags on 401 {error:'sign_in'} and still throws a typed error", async () => {
    vi.stubGlobal("fetch", reply(401, { error: "sign_in", message: "Sign in to use the AI features." }));
    const err = await postJson("/api/feedback/judge", {}, z.any()).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).isSignIn).toBe(true);
    expect(useSignInPrompt.getState().needed).toBe(true);
  });

  it("ignores other errors and offline", async () => {
    vi.stubGlobal("fetch", reply(402, { error: "budget_exceeded" }));
    await getJson("/api/x", z.any()).catch(() => undefined);
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("offline"); }));
    await postJson("/api/x", {}, z.any()).catch(() => undefined);
    vi.stubGlobal("fetch", reply(403, { error: "forbidden" }));
    await postJson("/api/x", {}, z.any()).catch(() => undefined);
    expect(useSignInPrompt.getState().needed).toBe(false);
  });

  it("checks raw responses (TTS) and stays dismissed once dismissed", async () => {
    await noteSignIn(new Response(JSON.stringify({ error: "sign_in" }), { status: 401 }));
    expect(useSignInPrompt.getState().needed).toBe(true);
    useSignInPrompt.getState().dismiss();
    await noteSignIn(new Response(JSON.stringify({ error: "sign_in" }), { status: 401 }));
    expect(useSignInPrompt.getState().dismissed).toBe(true);
  });
});
