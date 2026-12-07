/**
 * Text intelligence provider layer. Every feature asks for structured JSON through
 * `generateJson`, passing a zod schema and a `mock` function. With an Anthropic key
 * the request goes to Claude; without one (or in tests) the mock answers. Either
 * way the result is parsed by the same zod schema, so the UI never sees malformed
 * output and features are testable with zero spend.
 *
 * Why native structured outputs: Claude's `output_config.format` constrains decoding
 * to our JSON schema (generated from the zod schema by the SDK's zodOutputFormat), so
 * replies are schema-shaped without the old "force a tool call" trick, which Sonnet 5.5
 * rejects. We still validate with zod afterwards (some zod limits like max lengths
 * cannot be expressed in the provider schema) and retry once with the validation
 * error. See docs/API_NOTES.md section 2: no temperature, no prefill on 5.5 models.
 */
import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import { env } from "../env";
import { assertBudget, recordCall } from "./budget";

export type ModelTier = "strong" | "fast";

export type GenerateJsonArgs<S extends z.ZodType> = {
  /** Route or task name, logged to ai_calls (e.g. "feedback.turn"). */
  task: string;
  schema: S;
  system: string;
  prompt: string;
  tier?: ModelTier;
  maxTokens?: number;
  /** Reasoning effort; per-turn feedback uses "low" to stay under the 3 s budget. */
  effort?: "low" | "medium" | "high";
  /** Deterministic fallback used when no key is configured or in tests. */
  mock: () => z.input<S> | Promise<z.input<S>>;
  /** Static, cacheable context (curriculum, story bible) placed before the prompt. */
  cacheableContext?: string;
  userId?: string;
};

export type GenerateJsonResult<T> = { data: T; mock: boolean; model: string; latencyMs: number };

let client: Anthropic | null = null;
function getClient(): Anthropic | null {
  const key = env.anthropicKey;
  if (!key) return null;
  client ??= new Anthropic({ apiKey: key });
  return client;
}

export function textProviderIsLive(): boolean {
  return getClient() !== null;
}

export async function generateJson<S extends z.ZodType>(args: GenerateJsonArgs<S>): Promise<GenerateJsonResult<z.output<S>>> {
  const started = Date.now();
  const anthropic = getClient();
  const model = args.tier === "strong" ? env.modelStrong : env.modelFast;

  if (!anthropic) {
    const data = args.schema.parse(await args.mock());
    const latencyMs = Date.now() - started;
    await recordCall({ route: args.task, provider: "mock", model: "mock", inputUnits: 0, outputUnits: 0, latencyMs, ok: true, userId: args.userId });
    return { data, mock: true, model: "mock", latencyMs };
  }

  await assertBudget();

  const format = zodOutputFormat(args.schema);

  // System prompt as blocks so the large static part can be prompt-cached.
  const system: Anthropic.TextBlockParam[] = [{ type: "text", text: args.system }];
  if (args.cacheableContext) system.push({ type: "text", text: args.cacheableContext, cache_control: { type: "ephemeral" } });

  let lastError = "";
  for (let attempt = 0; attempt < 2; attempt++) {
    const prompt = attempt === 0 ? args.prompt : `${args.prompt}\n\nYour previous answer failed validation: ${lastError}. Fix it and answer again.`;
    let inputTokens = 0;
    let outputTokens = 0;
    try {
      const res = await anthropic.messages.create({
        model,
        max_tokens: args.maxTokens ?? 1500,
        system,
        output_config: { format, effort: args.effort ?? (args.tier === "strong" ? "medium" : "low") },
        messages: [{ role: "user", content: prompt }],
      });
      inputTokens = res.usage.input_tokens + (res.usage.cache_read_input_tokens ?? 0) + (res.usage.cache_creation_input_tokens ?? 0);
      outputTokens = res.usage.output_tokens;
      const latencyMs = Date.now() - started;
      if (res.stop_reason === "refusal") {
        await recordCall({ route: args.task, provider: "anthropic", model, inputUnits: inputTokens, outputUnits: outputTokens, units: { input: inputTokens, output: outputTokens }, latencyMs, ok: false, userId: args.userId });
        throw new Error(`Model refused for ${args.task}`);
      }
      const text = res.content.find((b) => b.type === "text");
      let raw: unknown;
      try { raw = JSON.parse(text && text.type === "text" ? text.text : ""); } catch { raw = undefined; }
      const parsed = args.schema.safeParse(raw);
      await recordCall({ route: args.task, provider: "anthropic", model, inputUnits: inputTokens, outputUnits: outputTokens, units: { input: inputTokens, output: outputTokens }, latencyMs, ok: parsed.success, userId: args.userId });
      if (parsed.success) return { data: parsed.data, mock: false, model, latencyMs };
      lastError = parsed.error.issues.slice(0, 5).map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
    } catch (err) {
      if (err instanceof Error && err.message.startsWith("Model refused")) throw err;
      const latencyMs = Date.now() - started;
      await recordCall({ route: args.task, provider: "anthropic", model, inputUnits: inputTokens, outputUnits: outputTokens, latencyMs, ok: false, userId: args.userId });
      throw err;
    }
  }
  throw new Error(`AI output failed validation for ${args.task}: ${lastError}`);
}

/** Plain-text completion for the rare place we want prose (e.g. Narrator lines). */
export async function generateText(args: { task: string; system: string; prompt: string; tier?: ModelTier; maxTokens?: number; mock: () => string; userId?: string }): Promise<{ text: string; mock: boolean }> {
  const res = await generateJson({
    task: args.task,
    schema: z.object({ text: z.string() }),
    system: args.system,
    prompt: args.prompt,
    tier: args.tier,
    maxTokens: args.maxTokens ?? 400,
    mock: () => ({ text: args.mock() }),
    userId: args.userId,
  });
  return { text: res.data.text, mock: res.mock };
}
