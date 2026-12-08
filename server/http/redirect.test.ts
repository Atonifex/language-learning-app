/** Open-redirect guard for the sign-in landing route (security audit L1). */
import { describe, expect, it } from "vitest";
import { safeNext } from "./redirect";

describe("safeNext", () => {
  it("keeps same-origin paths", () => {
    expect(safeNext("/partner/join?token=abc")).toBe("/partner/join?token=abc");
    expect(safeNext(null)).toBe("/");
  });
  it("rejects other hosts in every disguise", () => {
    for (const bad of ["//evil.example", "/\\evil.example", "/\\/evil.example", "https://evil.example", "/\t/evil.example", "/x/..//evil.example", "/%2e//evil.example"]) expect(safeNext(bad)).toBe("/");
  });
});
