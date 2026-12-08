/** Drill picker, content parsing and SSML allowlist tests. */
import { describe, expect, it } from "vitest";
import type { ErrorLogEntry } from "@/lib/schemas";
import { DRILLS, expectedForItem, getDrill, pairItems, parseContrast } from "./drills";
import { familyOptions, FAMILY_ITEMS } from "./family";
import { FAST_ITEMS, fastOptions } from "./fast-speech";
import { pickAccentDrill, toTarget } from "./pick";
import { resolveSsmlRef, sapiFromPinyin } from "./ssml";

const entry = (key: string, status: ErrorLogEntry["status"], count: number): ErrorLogEntry => ({
  id: key, errorType: "tone", key, example: "x", count, hitsSinceLastError: 0, lastSeen: "2026-12-01T00:00:00Z", status, source: "engine",
});

describe("pickAccentDrill", () => {
  it("defaults to half thirds with nothing known", () => {
    const p = pickAccentDrill([]);
    expect(p.target).toBe("half_third");
    expect(p.items).toHaveLength(4);
    expect(p.minutes).toBe(2);
    expect(p.href).toMatch(/^\/accent\/drill\/ad-half-third\?items=/);
  });
  it("follows the learner model's weak-point order", () => {
    expect(pickAccentDrill(["n_ng", "half_third"]).target).toBe("n_ng");
    expect(pickAccentDrill(["complex_sentences", "neutral_tone"]).target).toBe("neutral_tone");
  });
  it("lets active error-log evidence outrank static weak points", () => {
    const p = pickAccentDrill(["half_third", entry("sound:u_umlaut", "active", 6)]);
    expect(p.target).toBe("u_umlaut");
    expect(p.reason).toMatch(/recent feedback/);
  });
  it("down-weights fixed entries", () => {
    expect(pickAccentDrill([entry("sound:n_ng", "fixed", 10), entry("sound:aspiration", "active", 1)]).target).toBe("aspiration");
  });
  it("avoids repeating the most recent drill when there's an alternative", () => {
    const p = pickAccentDrill(["half_third", "neutral_tone"], { recentDrillIds: ["ad-half-third"] });
    expect(p.target).toBe("neutral_tone");
    expect(pickAccentDrill(["half_third"], { recentDrillIds: ["ad-half-third"] }).target).toBe("half_third");
  });
  it("rotates through focus sounds across days with planned-drill history", () => {
    const weak = ["half_third", "neutral_tone", "n_ng"];
    const seq: string[] = [];
    for (let d = 0; d < 4; d++) seq.unshift(pickAccentDrill(weak, { recentDrillIds: [...seq], now: new Date(2026, 11, 1 + d) }).drillId);
    // newest first: day 4 comes back to the top sound after the other two had a turn
    expect(seq.reverse()).toEqual(["ad-half-third", "ad-neutral-tone", "ad-n-ng", "ad-half-third"]);
  });
  it("breaks exact ties by date, deterministically", () => {
    const a = pickAccentDrill(["half_third"], { now: new Date(2026, 11, 7, 8) });
    const b = pickAccentDrill(["half_third"], { now: new Date(2026, 11, 7, 21) });
    expect(a.drillId).toBe(b.drillId);
  });
  it("rotates items by day but is stable within a day", () => {
    const a = pickAccentDrill(["half_third"], { now: new Date(2026, 11, 7, 8) });
    const b = pickAccentDrill(["half_third"], { now: new Date(2026, 11, 7, 22) });
    const c = pickAccentDrill(["half_third"], { now: new Date(2026, 11, 8, 8) });
    expect(a.items).toEqual(b.items);
    expect(a.items).not.toEqual(c.items);
  });
  it("maps keys and aliases", () => {
    expect(toTarget("sound:half_third")).toBe("half_third");
    expect(toTarget("tone:half3")).toBe("half_third");
    expect(toTarget("ü")).toBe("u_umlaut");
    expect(toTarget("grammar:的>得")).toBeNull();
  });
});

describe("drill content", () => {
  it("has the 11 sets", () => {
    expect(DRILLS).toHaveLength(11);
  });
  it("parses minimal-pair partners", () => {
    expect(parseContrast("路 lù (road)")).toEqual({ zh: "路", pinyin: "lù", en: "road" });
    expect(parseContrast("你去。Nǐ qù. (You go.)")).toEqual({ zh: "你去。", pinyin: "Nǐ qù.", en: "You go." });
    expect(parseContrast("东西 dōngxī (east and west)")?.pinyin).toBe("dōngxī");
    for (const d of DRILLS) for (const it of d.items) if (it.contrastWith) expect(parseContrast(it.contrastWith), `${d.id} ${it.contrastWith}`).not.toBeNull();
  });
  it("every item yields one expected syllable per character", () => {
    for (const d of DRILLS) for (const it of d.items) {
      const exp = expectedForItem(d, it);
      expect(exp.length, `${d.id} ${it.zh}`).toBe([...it.zh].filter((c) => /\p{Script=Han}/u.test(c)).length);
    }
  });
  it("sound sets have pairs for discrimination", () => {
    for (const id of ["ad-u-umlaut", "ad-n-ng", "ad-aspiration", "ad-tone2-tone3"]) expect(pairItems(getDrill(id)!).length).toBeGreaterThanOrEqual(4);
  });
});

describe("SSML allowlist", () => {
  it("builds SAPI phonemes from authored pinyin", () => {
    expect(sapiFromPinyin("东西", "dōngxi")).toBe("dong 1 xi 5");
    expect(sapiFromPinyin("东西", "dōngxī")).toBe("dong 1 xi 1");
    expect(sapiFromPinyin("绿", "lǜ")).toBe("lv 4");
  });
  it("resolves neutral-tone drill pairs, family items and fast-speech overrides", () => {
    expect(resolveSsmlRef("drill:ad-neutral-tone:0:main")?.ssmlInner).toBe('<phoneme alphabet="sapi" ph="dong 1 xi 5">东西</phoneme>');
    expect(resolveSsmlRef("drill:ad-neutral-tone:0:contrast")?.ssmlInner).toContain('ph="dong 1 xi 1"');
    expect(resolveSsmlRef("family:fa-niunai")?.ssmlInner).toBe('<phoneme alphabet="sapi" ph="liu 2 lai 3">牛奶</phoneme>');
    expect(resolveSsmlRef("fast:fs-zhege")?.ssmlInner).toContain("zhei 4 ge 5");
  });
  it("rejects anything not on the allowlist", () => {
    expect(resolveSsmlRef("drill:ad-half-third:0:main")).toBeNull(); // plain TTS is right there
    expect(resolveSsmlRef("family:<voice>")).toBeNull();
    expect(resolveSsmlRef("fast:fs-sha")).toBeNull();
    expect(resolveSsmlRef('<speak><voice name="x">hi</voice></speak>')).toBeNull();
  });
  it("every family item resolves to valid SSML", () => {
    for (const f of FAMILY_ITEMS) expect(resolveSsmlRef(`family:${f.id}`), f.id).not.toBeNull();
  });
});

describe("quiz options", () => {
  it("family options contain exactly one correct answer, the trap and 4 unique words", () => {
    for (const f of FAMILY_ITEMS) {
      const o = familyOptions(f, 3);
      expect(o.filter((x) => x.correct)).toHaveLength(1);
      expect(new Set(o.map((x) => x.zh)).size).toBe(o.length);
      expect(o.length).toBe(4);
      if (f.trap) expect(o.some((x) => x.zh === f.trap!.zh)).toBe(true);
    }
  });
  it("fast-speech options are unique with one correct", () => {
    for (const f of FAST_ITEMS) {
      const o = fastOptions(f, 1);
      expect(o.filter((x) => x.correct)).toHaveLength(1);
      expect(new Set(o.map((x) => x.label)).size).toBe(o.length);
      expect(o.length).toBe(4);
    }
  });
});
