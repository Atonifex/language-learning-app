/** Render tests for the Today pieces: quick modes link out, the story card shows the cliffhanger. */
import { afterEach, describe, expect, it, vi } from "vitest";

// NODE_ENV=production in the container loads React's production build (no act()).
vi.hoisted(() => { (process.env as Record<string, string>).NODE_ENV = "test"; });

import { cleanup, render, screen } from "@testing-library/react";
import { QuickModes } from "./quick-modes";
import { TodayStoryCard } from "./story-card";

afterEach(cleanup);

describe("Today", () => {
  it("quick modes: Rip Cards, Accent Lab, News Desk, Free Talk, Arcade", () => {
    render(<QuickModes />);
    const hrefs = screen.getAllByRole("link").map((a) => a.getAttribute("href"));
    expect(hrefs).toEqual(["/cards/rip", "/accent", "/news", "/talk", "/arcade"]);
  });

  it("story card: last cliffhanger with the partner's name filled in", () => {
    render(<TodayStoryCard fill={(s) => s.replaceAll("{partnerName}", "小月")} card={{
      slug: "meet-the-family", title: { zh: "见家长", en: "Meet the Family" }, tagline: "t", started: true, complete: false, chapterId: "c2", chapterNumber: 2,
      chapterTitle: { zh: "家宴", en: "The banquet" }, cliffhanger: "{partnerName} hasn't told you about the uncle.", chaptersDone: 1, chapterCount: 15,
    }} />);
    expect(screen.getByTestId("today-story").getAttribute("href")).toBe("/story/meet-the-family");
    expect(screen.getByText(/Last time… 小月 hasn't told you about the uncle\./)).toBeTruthy();
  });
});
