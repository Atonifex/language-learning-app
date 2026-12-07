/**
 * Story content loader. Reads bibles from content/zh/stories/<slug>/bible.json,
 * validates them with the StoryBible zod schema and caches them in memory (bibles are
 * ~250 KB each; parsing once per server instance keeps every request fast). Spanish
 * legacy stories (content/es/stories/*.json) go through the normaliser so the same
 * player runs them.
 *
 * Signed content (Story Remix, Life Hooks) is accepted back from the client only
 * when its HMAC verifies (server/story/sign.ts).
 */
import "server-only";
import fs from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { ContentPack, FastSpeechItem, Pattern, StoryBible } from "@/lib/schemas";
import { bibleToPlayable, summarize } from "@/lib/story/playable";
import { normalizeEsStory } from "@/lib/story/es-normalize";
import { SideQuest, type PlayableStory, type StorySummary } from "@/lib/story/types";
import { HttpError } from "@/server/http/route";
import { verifyStory } from "./sign";

const ROOT = path.join(process.cwd(), "content");
const cache = new Map<string, Promise<unknown>>();

/** Memoise a promise; failed loads are evicted so a fixed file can be retried. */
function once<T>(key: string, load: () => Promise<T>): Promise<T> {
  let p = cache.get(key) as Promise<T> | undefined;
  if (!p) {
    p = load();
    cache.set(key, p);
    p.catch(() => cache.delete(key));
  }
  return p;
}

export function _clearContentCache() { cache.clear(); }

async function readJson(file: string): Promise<unknown> {
  return JSON.parse(await fs.readFile(file, "utf8"));
}

export async function zhSlugs(): Promise<string[]> {
  return once("zh:slugs", async () => {
    const dir = path.join(ROOT, "zh", "stories");
    const entries = await fs.readdir(dir, { withFileTypes: true });
    const slugs: string[] = [];
    for (const e of entries) {
      if (!e.isDirectory()) continue;
      try { await fs.access(path.join(dir, e.name, "bible.json")); slugs.push(e.name); } catch { /* folder without a bible yet */ }
    }
    return slugs.sort();
  });
}

export async function esSlugs(): Promise<string[]> {
  return once("es:slugs", async () => {
    const dir = path.join(ROOT, "es", "stories");
    try {
      return (await fs.readdir(dir)).filter((f) => f.endsWith(".json") && !f.includes("backup")).map((f) => f.replace(/\.json$/, "")).sort();
    } catch { return []; }
  });
}

const SLUG = /^[a-z0-9-]+$/;

export async function loadBible(slug: string): Promise<StoryBible> {
  if (!SLUG.test(slug)) throw new HttpError(400, "bad_slug");
  if (!(await zhSlugs()).includes(slug)) throw new HttpError(404, "story_not_found");
  return once(`bible:${slug}`, async () => StoryBible.parse(await readJson(path.join(ROOT, "zh", "stories", slug, "bible.json"))));
}

/** Any built-in story by slug (zh bible or es legacy), as a PlayableStory. */
export async function getPlayable(slug: string): Promise<PlayableStory> {
  if (!SLUG.test(slug)) throw new HttpError(400, "bad_slug");
  if ((await zhSlugs()).includes(slug)) return once(`play:${slug}`, async () => bibleToPlayable(await loadBible(slug)));
  if ((await esSlugs()).includes(slug)) return once(`play:es:${slug}`, async () => normalizeEsStory(await readJson(path.join(ROOT, "es", "stories", `${slug}.json`))));
  throw new HttpError(404, "story_not_found");
}

/**
 * Resolve the story a request refers to: built-in by slug, or client-held content the
 * server signed earlier. Unsigned or tampered content is rejected.
 */
export async function resolveStory(slug: string, signed?: unknown): Promise<PlayableStory> {
  if (signed !== undefined && signed !== null) {
    const story = signed as PlayableStory;
    if (typeof story !== "object" || story.slug !== slug || !verifyStory(story)) throw new HttpError(403, "unsigned_content");
    return story;
  }
  return getPlayable(slug);
}

export async function listSummaries(lang: "zh" | "es"): Promise<StorySummary[]> {
  const slugs = lang === "zh" ? await zhSlugs() : await esSlugs();
  const all = await Promise.all(slugs.map((s) => getPlayable(s).then(summarize)));
  // Complete stories first (playable now), then skeletons ("coming soon").
  return all.sort((a, b) => (a.status === b.status ? 0 : a.status === "complete" ? -1 : 1));
}

export async function getSideQuests(): Promise<SideQuest[]> {
  return once("side-quests", async () => z.array(SideQuest).parse(await readJson(path.join(ROOT, "zh", "stories", "side-quests.json"))));
}

export async function getPatterns(): Promise<Map<string, Pattern>> {
  return once("patterns", async () => {
    const list = z.array(Pattern).parse(await readJson(path.join(ROOT, "zh", "curriculum", "patterns.json")));
    return new Map(list.map((p) => [p.id, p]));
  });
}

export async function getPacks(): Promise<ContentPack[]> {
  return once("packs", async () => {
    const dir = path.join(ROOT, "zh", "curriculum", "packs");
    const files = (await fs.readdir(dir)).filter((f) => f.endsWith(".json")).sort();
    return Promise.all(files.map(async (f) => ContentPack.parse(await readJson(path.join(dir, f)))));
  });
}

export async function getFastSpeech(): Promise<FastSpeechItem[]> {
  return once("fast-speech", async () => z.array(FastSpeechItem).parse(await readJson(path.join(ROOT, "zh", "curriculum", "fast-speech.json"))));
}

/** Short, readable pattern descriptions for prompts: "jiranjiu = 既然…就… (Since…, then…)". */
export async function describePatterns(ids: readonly string[]): Promise<string> {
  const all = await getPatterns();
  return ids.map((id) => {
    const p = all.get(id);
    return p ? `${id} = ${p.pattern} (${p.meaning_en.split(/[.;—]/)[0]!.trim()}); e.g. ${p.examples[0]?.zh ?? ""}` : id;
  }).join("\n");
}
