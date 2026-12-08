/**
 * Server-only environment access. Every provider asks here whether its key exists;
 * a missing key (or PRIMER_FORCE_MOCKS=1) switches that provider to its mock. This
 * is how the whole app stays runnable and testable before any key is added.
 */
import "server-only";

function read(name: string): string | undefined {
  const v = process.env[name];
  return v && v.trim().length > 0 ? v.trim() : undefined;
}

const forceMocks = () => read("PRIMER_FORCE_MOCKS") === "1" || read("PRIMER_FORCE_MOCKS") === "true";

export const env = {
  get anthropicKey() { return forceMocks() ? undefined : read("ANTHROPIC_API_KEY"); },
  get openaiKey() { return forceMocks() ? undefined : read("OPENAI_API_KEY"); },
  get azureKey() { return forceMocks() ? undefined : read("AZURE_SPEECH_KEY"); },
  get azureRegion() { return read("AZURE_SPEECH_REGION") ?? "eastus"; },
  get geminiKey() { return forceMocks() ? undefined : read("GEMINI_API_KEY"); },
  get supabaseUrl() { return read("NEXT_PUBLIC_SUPABASE_URL"); },
  get supabasePublishableKey() { return read("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"); },
  get supabaseSecretKey() { return forceMocks() ? undefined : read("SUPABASE_SECRET_KEY"); },
  get modelStrong() { return read("PRIMER_MODEL_STRONG") ?? "claude-sonnet-5-5"; },
  get modelFast() { return read("PRIMER_MODEL_FAST") ?? "claude-haiku-5-5"; },
  get realtimeModel() { return read("PRIMER_REALTIME_MODEL") ?? "gpt-realtime-2.1-mini"; },
  get realtimePremiumModel() { return read("PRIMER_REALTIME_PREMIUM_MODEL") ?? "gpt-realtime-2.1"; },
  get dailyBudgetUsd() { return Number(read("DAILY_AI_BUDGET_USD") ?? 3); },
  get monthlyBudgetUsd() { return Number(read("MONTHLY_AI_BUDGET_USD") ?? 60); },
  get cronSecret() { return read("CRON_SECRET"); },
  get imagesEnabled() { return read("PRIMER_ENABLE_IMAGES") === "true" && !!this.geminiKey; },
};

/** Which providers are live vs mocked; surfaced in Settings so Ivan always knows. */
export function providerStatus() {
  return {
    text: env.anthropicKey ? "live" : "mock",
    realtime: env.openaiKey ? "live" : "mock",
    speech: env.azureKey ? "live" : "mock",
    db: env.supabaseUrl && env.supabasePublishableKey ? "live" : "local",
    images: env.imagesEnabled ? "live" : "off",
  } as const;
}
export type ProviderStatus = ReturnType<typeof providerStatus>;
