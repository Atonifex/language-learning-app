// Pattern detection used by the validator and games.
import { describe, expect, it } from "vitest";
import { hasPattern, patternParts } from "./patterns";
import { accentPhonemes, heardSyllables } from "./accent";
import { normalizeEsStory } from "./es-normalize";

describe("pattern matcher", () => {
  it("splits pattern strings into ordered parts with alternatives", () => {
    expect(patternParts("既然…就…")).toEqual([["既然"], ["就"]]);
    expect(patternParts("不仅…而且/还…")).toEqual([["不仅"], ["而且", "还"]]);
    expect(patternParts("并不/并没(有)")).toEqual([["并不", "并没"]]);
    expect(patternParts("V+起来(想起来)")).toEqual([["起来"]]);
  });
  it("requires the parts in order", () => {
    const p = { id: "jiranjiu", pattern: "既然…就…" };
    expect(hasPattern("既然来了，就多住几天吧。", p)).toBe(true);
    expect(hasPattern("就这样吧，既然你说了。", p)).toBe(false);
    expect(hasPattern("毕竟他是长辈。", { id: "bijing", pattern: "毕竟" })).toBe(true);
  });
  it("reads ' / ' as two alternative frames, either of which counts", () => {
    const p = { id: "baifenzhi", pattern: "占…的百分之… / 比…增长了百分之…" };
    expect(hasPattern("银行客户占我们收入的百分之六十。", p)).toBe(true);
    expect(hasPattern("去年营收比前年增长了百分之十八。", p)).toBe(true);
    // Still needs a whole frame, in order.
    expect(hasPattern("的百分之六十都占了。", p)).toBe(false);
    expect(hasPattern("今年增长了。", p)).toBe(false);
  });
  it("uses regex overrides for slot patterns", () => {
    expect(hasPattern("我听不懂他说的话。", { id: "debu", pattern: "V得/不+complement(说不清楚)" })).toBe(true);
    expect(hasPattern("我不喜欢。", { id: "debu", pattern: "V得/不+complement(说不清楚)" })).toBe(false);
  });
});

describe("accent phonemes", () => {
  it("keeps the intended tones on the heard syllables", () => {
    expect(accentPhonemes("牛奶", "liu lai")?.sapi).toBe("liu 2 lai 3");
    expect(accentPhonemes("牛奶", "liu lai")?.ssmlInner).toBe('<phoneme alphabet="sapi" ph="liu 2 lai 3">牛奶</phoneme>');
    expect(accentPhonemes("生姜", "shen")).toBeNull();
  });
  it("extracts Mandarin syllables from mixed 'heard' fields", () => {
    expect(heardSyllables("侬好 (nong ho)")).toBe("nong ho");
    expect(heardSyllables("liu lai")).toBe("liu lai");
    expect(heardSyllables("…伐？(va)")).toBe("va");
  });
});

describe("Spanish legacy normaliser", () => {
  it("turns the legacy graph format (which the old loader rejected) into chapters", () => {
    const s = normalizeEsStory({
      id: "cia-b2", title: "Operativo", difficulty: "B2", setting: "CDMX", personas: ["camila"], sceneIds: ["a", "b"],
      scenes: [
        { id: "a", narrative: "Camila te entrega un sobre.", assessment: { type: "speak", prompt: "Pregunta algo.", level: "B2" }, choices: [{ id: "x", label: "Entendido.", next: "b" }, { id: "y", label: "¿Riesgos?", next: "b" }] },
        { id: "b", narrative: "Fin.", choices: [] },
      ],
    });
    expect(s.lang).toBe("es");
    expect(s.level).toBe("B2");
    expect(s.cast[0]!.name).toBe("Camila");
    expect(s.chapters.map((c) => c.beats.map((b) => b.type))).toEqual([["narration", "speak", "choice"], ["narration"]]);
  });
});
