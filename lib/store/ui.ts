/**
 * Small global UI store (Zustand): active language, pinyin mode, toasts and the
 * reward overlay. Persisted preferences also live in the profile (IndexedDB); this
 * store is the fast in-memory copy every component reads synchronously.
 */
import { create } from "zustand";
import type { LanguageCode, PinyinMode } from "@/lib/schemas";

export type Toast = { id: number; text: string; tone: "info" | "good" | "warn" | "bad" };

/** A reward event shown by <RewardLayer/>: XP pops, combo flashes, surprise chests. */
export type RewardEvent = { id: number; kind: "xp" | "combo" | "chest" | "streak" | "levelup" | "confetti"; label: string; amount?: number };

type UiState = {
  lang: LanguageCode;
  pinyinMode: PinyinMode;
  toasts: Toast[];
  rewards: RewardEvent[];
  setLang: (l: LanguageCode) => void;
  setPinyinMode: (m: PinyinMode) => void;
  toast: (text: string, tone?: Toast["tone"]) => void;
  dismissToast: (id: number) => void;
  reward: (e: Omit<RewardEvent, "id">) => void;
  clearReward: (id: number) => void;
};

let seq = 1;

export const useUi = create<UiState>((set) => ({
  lang: "zh",
  pinyinMode: "tap",
  toasts: [],
  rewards: [],
  setLang: (lang) => set({ lang }),
  setPinyinMode: (pinyinMode) => set({ pinyinMode }),
  toast: (text, tone = "info") => {
    const id = seq++;
    set((s) => ({ toasts: [...s.toasts, { id, text, tone }] }));
    setTimeout(() => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })), 3200);
  },
  dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
  reward: (e) => {
    const id = seq++;
    set((s) => ({ rewards: [...s.rewards, { ...e, id }] }));
    setTimeout(() => set((s) => ({ rewards: s.rewards.filter((r) => r.id !== id) })), 1800);
  },
  clearReward: (id) => set((s) => ({ rewards: s.rewards.filter((r) => r.id !== id) })),
}));
