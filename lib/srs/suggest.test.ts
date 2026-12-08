/** Rating suggestion from correctness, response time, card type and judge score. */
import { describe, expect, it } from "vitest";
import { suggestRating } from "./suggest";

describe("suggestRating", () => {
  it("wrong is always Again", () => {
    expect(suggestRating({ correct: false, responseMs: 500, cardType: "recognition" })).toBe(1);
  });
  it("uses per-type time thresholds", () => {
    expect(suggestRating({ correct: true, responseMs: 1500, cardType: "recognition" })).toBe(4);
    expect(suggestRating({ correct: true, responseMs: 5000, cardType: "recognition" })).toBe(3);
    expect(suggestRating({ correct: true, responseMs: 9000, cardType: "recognition" })).toBe(2);
    // 9 s is fast for a pattern card
    expect(suggestRating({ correct: true, responseMs: 9000, cardType: "pattern" })).toBe(4);
  });
  it("caps by judge score and help used", () => {
    expect(suggestRating({ correct: true, responseMs: 1000, cardType: "say_it", score: 0.8 })).toBe(3);
    expect(suggestRating({ correct: true, responseMs: 1000, cardType: "say_it", score: 0.6 })).toBe(2);
    expect(suggestRating({ correct: true, responseMs: 1000, cardType: "cloze", helped: true })).toBe(2);
  });
});
