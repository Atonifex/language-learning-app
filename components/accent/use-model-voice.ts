"use client";
/**
 * The model voice for every Accent Lab clip, from profile.voicePrefs.modelVoice
 * (male by default, spec 6.7). One small hook so every screen agrees.
 */
import { useCallback, useEffect, useState } from "react";
import { getProfile, saveProfile } from "@/lib/local/profile";
import { DEFAULT_MODEL_VOICE } from "@/lib/accent/voices";

export function useModelVoice(): [string, (v: string) => Promise<void>] {
  const [voice, setVoice] = useState(DEFAULT_MODEL_VOICE);
  useEffect(() => {
    let alive = true;
    void getProfile().then((p) => { if (alive) setVoice(p.voicePrefs.modelVoice || DEFAULT_MODEL_VOICE); }).catch(() => undefined);
    return () => { alive = false; };
  }, []);
  const update = useCallback(async (v: string) => {
    setVoice(v);
    const p = await getProfile();
    await saveProfile({ voicePrefs: { ...p.voicePrefs, modelVoice: v, preferMale: !v.includes("Xiao") } });
  }, []);
  return [voice, update];
}
