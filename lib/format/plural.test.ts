import { describe, expect, it } from "vitest";
import { plural } from "./plural";

describe("plural", () => {
  it("says 1 word, not 1 words", () => {
    expect(plural(1, "word")).toBe("1 word");
    expect(plural(0, "word")).toBe("0 words");
    expect(plural(1200, "word")).toBe("1,200 words");
    expect(plural(2, "story", "stories")).toBe("2 stories");
  });
});
