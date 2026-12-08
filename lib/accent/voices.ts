/**
 * Model voices the learner can pick for the Accent Lab (spec 6.7: male by default).
 * Mirrors VOICES in server/speech/azure.ts, which is server-only and can't be imported
 * into client components; keep the two lists in sync.
 */
export const MODEL_VOICES = {
  male: [
    { id: "zh-CN-YunxiNeural", label: "Yunxi", note: "young adult, relaxed (default)" },
    { id: "zh-CN-YunjianNeural", label: "Yunjian", note: "deeper, storytelling" },
    { id: "zh-CN-YunyangNeural", label: "Yunyang", note: "clear, newsreader" },
    { id: "zh-CN-YunyeNeural", label: "Yunye", note: "calm, mature" },
    { id: "zh-CN-YunzeNeural", label: "Yunze", note: "older, warm" },
  ],
  female: [
    { id: "zh-CN-XiaoxiaoNeural", label: "Xiaoxiao", note: "bright, chatty" },
    { id: "zh-CN-XiaoyiNeural", label: "Xiaoyi", note: "soft, lively" },
  ],
} as const;

export const DEFAULT_MODEL_VOICE = "zh-CN-YunxiNeural";

export function isMaleVoice(id: string): boolean {
  return MODEL_VOICES.male.some((v) => v.id === id);
}

export function voiceLabel(id: string): string {
  return [...MODEL_VOICES.male, ...MODEL_VOICES.female].find((v) => v.id === id)?.label ?? id.replace(/^zh-CN-|Neural$/g, "");
}
