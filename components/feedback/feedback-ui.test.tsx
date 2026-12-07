/**
 * Render tests for the feedback components: chips open the detail sheet, the Upgrade
 * Report shows said → corrected → native → B2 and hands priorities to onMakeCards,
 * pronunciation colours follow accuracy, and the micro banner fires a haptic.
 */
import { afterEach, describe, expect, it, vi } from "vitest";

// The container exports NODE_ENV=production, which loads React's production build
// (no act()) and breaks Testing Library. Force the dev build for this file; vi.hoisted
// runs before the imports below are evaluated.
vi.hoisted(() => { (process.env as Record<string, string>).NODE_ENV = "test"; });

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { PronunciationResult, TurnFeedback, UpgradeReport } from "@/lib/schemas";
import { MicroFeedback, PronunciationView, RegisterMeter, TurnChips, UpgradeReportView, WeeklyReportView } from "./index";

afterEach(cleanup);

const turnFb: TurnFeedback = {
  verdict: "amber",
  understood: true,
  praise: "Nice use of 反正 to wave it off.",
  recast: "哦，你昨天去了商店啊。",
  items: [{
    category: "grammar", severity: 2, original: "我去了商店昨天。", corrected: "我昨天去了商店。", natural: "我昨天去了趟商店。",
    explanation_en: "Time words go before the verb.", confidence: 0.85, acceptable_variants: [], example_zh: "我昨天去了超市。",
  }],
};

describe("TurnChips", () => {
  it("shows the verdict chip and one chip per item; tapping opens the detail", () => {
    render(<TurnChips feedback={turnFb} />);
    expect(screen.getByRole("button", { name: /Better way/ })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Grammar: show details/ }));
    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(screen.getByText("Time words go before the verb.")).toBeTruthy();
    expect(screen.getByText("Corrected")).toBeTruthy();
    expect(screen.getByText("How a native says it")).toBeTruthy();
  });

  it("renders a stable loading state", () => {
    render(<TurnChips loading />);
    expect(screen.getByLabelText("Checking your line")).toBeTruthy();
  });
});

const report: UpgradeReport = {
  priorities: [{
    said: "我是坐高铁来了。", corrected: "我是坐高铁来的。", natural: "我坐高铁来的。", advanced: "我之所以坐高铁来，是因为比飞机方便。",
    why: "For details of a past event use 是…的.", category: "grammar", pattern_id: "shide",
  }],
  didWell: "You reached for 既然…就… on your own.",
  register: { formality: -0.2, softness: 0.5, notes: ["Cutesy markers: 人家"] },
  structuresUsed: ["jiranjiu"],
};

describe("UpgradeReportView", () => {
  it("shows the priority ladder, did-well, register and structures", () => {
    render(<UpgradeReportView report={report} onMakeCards={null} />);
    for (const label of ["You said", "Corrected", "Native", "B2 version"]) expect(screen.getAllByText(label).length).toBeGreaterThan(0);
    expect(screen.getByText(/You reached for/)).toBeTruthy();
    expect(screen.getByText("既然…就…")).toBeTruthy(); // id → label
    expect(screen.getAllByRole("meter")).toHaveLength(2);
    expect(screen.getByRole("button", { name: /Say it/ })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Add to cards/ })).toBeNull(); // null → no button
  });

  it("passes the priorities to onMakeCards", async () => {
    const onMakeCards = vi.fn().mockResolvedValue(undefined);
    render(<UpgradeReportView report={report} onMakeCards={onMakeCards} />);
    fireEvent.click(screen.getByRole("button", { name: "Add to cards" }));
    await waitFor(() => expect(onMakeCards).toHaveBeenCalledWith(report.priorities));
    await waitFor(() => expect(screen.getByRole("button", { name: /Added to cards/ })).toBeTruthy());
  });
});

describe("PronunciationView", () => {
  it("colours each character by accuracy and shows the tip and the slot", () => {
    const result: PronunciationResult = {
      referenceText: "你好", recognizedText: "你好", accuracy: 70, fluency: 80, completeness: 100, overall: 75,
      tip: "你 here is a half third tone: drop low and stay there.", items: [],
      syllables: [
        { char: "你", pinyin: "nǐ", expectedTone: 3, accuracy: 50, errorType: "Mispronunciation" },
        { char: "好", pinyin: "hǎo", expectedTone: 3, accuracy: 92, errorType: "None" },
      ],
    };
    render(<PronunciationView result={result}><div>pitch-slot</div></PronunciationView>);
    expect(screen.getByLabelText(/你, nǐ, third tone, accuracy 50/).className).toContain("bg-bad-tint");
    expect(screen.getByLabelText(/好, hǎo, third tone, accuracy 92/).className).toContain("bg-good-tint");
    expect(screen.getByText(/half third tone/)).toBeTruthy();
    expect(screen.getByText("pitch-slot")).toBeTruthy();
  });
});

describe("MicroFeedback", () => {
  it("shows the answer and why, and fires a haptic", () => {
    const vibrate = vi.fn();
    Object.defineProperty(navigator, "vibrate", { value: vibrate, configurable: true });
    const onNext = vi.fn();
    render(<MicroFeedback correct={false} answer="我想买一杯咖啡" yourAnswer="我想卖一杯咖啡" why="Tone slip: 买 dips low." onNext={onNext} silent />);
    expect(screen.getByText("Not quite")).toBeTruthy();
    expect(screen.getByText("Tone slip: 买 dips low.")).toBeTruthy();
    expect(vibrate).toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(onNext).toHaveBeenCalled();
  });
});

describe("RegisterMeter and WeeklyReportView", () => {
  it("warns when the softness is high", () => {
    render(<RegisterMeter meter={{ formality: 0, softness: 0.6, notes: [] }} />);
    expect(screen.getByText(/Leaning soft/)).toBeTruthy();
  });

  it("renders the Narrator's report", () => {
    render(<WeeklyReportView report={{ narratorIntro: "说书人 here. Good week.", errorsFixed: ["他跑的很快 → 他跑得很快"], newStructuresUsed: ["既然…就…"], accentTrend: "Up 4 points.", nextFocus: ["是…的"], partnerCheckPrompt: "Ask 小雨 to listen." }} />);
    expect(screen.getByText("Up 4 points.")).toBeTruthy();
    expect(screen.getByLabelText("Weekly Report")).toBeTruthy();
  });
});
