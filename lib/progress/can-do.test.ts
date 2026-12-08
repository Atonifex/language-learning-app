// Can-do checklist: auto evidence for news, accent and partner checks; manual ticks.
import { describe, expect, it } from "vitest";
import type { CanDo } from "@/lib/schemas";
import { canDoStatuses, newsStoriesDiscussed, type CanDoInputs } from "./can-do";

const items: CanDo[] = [
  { id: "cd-media-1", domain: "media", by: "2027-03", text_en: "read news", evidence: "" },
  { id: "cd-accent-1", domain: "accent", by: "2027-03", text_en: "tones", evidence: "" },
  { id: "cd-accent-2", domain: "accent", by: "2027-06", text_en: "partner", evidence: "" },
  { id: "cd-family-1", domain: "family", by: "2027-03", text_en: "intro", evidence: "" },
];

const base: CanDoInputs = { attempts: [], errorLog: [], partnerRatings: [], completedChapters: [], chapterCanDo: {}, manual: {} };
const newsAttempts = (story: string) => [
  ...["q1", "q2", "q3"].map((q) => ({ context: "news" as const, ref: `news:${story}:${q}`, scores: { correct: 1 }, createdAt: "" })),
  { context: "news" as const, ref: `news:${story}:discuss`, createdAt: "" },
];

describe("can-do", () => {
  it("counts news stories fully answered and discussed", () => {
    expect(newsStoriesDiscussed([...newsAttempts("a"), ...newsAttempts("b").slice(1)])).toBe(1);
  });
  it("meets cd-media-1 after 3 stories, accent ones from error log and partner", () => {
    const s = canDoStatuses(items, {
      ...base,
      attempts: [...newsAttempts("a"), ...newsAttempts("b"), ...newsAttempts("c")],
      errorLog: [{ key: "half_third", status: "fixed" }, { key: "neutral_tone", status: "improving" }],
      partnerRatings: [{ rating: "native", kind: "accent_check", createdAt: "" }, { rating: "native", kind: "accent_check", createdAt: "" }, { rating: "bit_off", kind: "accent_check", createdAt: "" }],
    });
    expect(s.find((x) => x.id === "cd-media-1")).toMatchObject({ met: true, auto: true });
    expect(s.find((x) => x.id === "cd-accent-1")).toMatchObject({ met: false, progress: 0.75 });
    expect(s.find((x) => x.id === "cd-accent-2")).toMatchObject({ met: true });
  });
  it("uses story evidence and manual ticks for the rest", () => {
    const s = canDoStatuses(items, { ...base, completedChapters: ["ch-1-1"], chapterCanDo: { "ch-1-1": ["cd-family-1"], "ch-2-1": ["cd-family-1"] } });
    expect(s.find((x) => x.id === "cd-family-1")).toMatchObject({ met: false, progress: 0.5 });
    const t = canDoStatuses(items, { ...base, manual: { "cd-family-1": true } });
    expect(t.find((x) => x.id === "cd-family-1")).toMatchObject({ met: true, manual: true, progress: 1 });
  });
});
