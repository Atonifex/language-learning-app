/**
 * Upserts the authored content into Supabase so other devices and server jobs see the
 * same stories: public.stories (whole bible as jsonb), public.characters
 * (`${slug}:${characterId}`) and public.patterns. Content in the repo is the source of
 * truth; the database is a mirror, so this is safe to re-run (upserts only, nothing
 * is deleted).
 *
 * Usage: npm run content:sync [-- --dry-run]
 * Needs NEXT_PUBLIC_SUPABASE_URL + SUPABASE_SECRET_KEY; without them it explains and
 * exits 0 (local-first mode needs no sync).
 */
import fs from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { Pattern, StoryBible } from "../lib/schemas";

const root = path.resolve(import.meta.dirname, "..", "content");
const dry = process.argv.includes("--dry-run");

function readJson(file: string): unknown {
  return JSON.parse(fs.readFileSync(file, "utf8"));
}

function bibles(): { slug: string; bible: z.output<typeof StoryBible> }[] {
  const dir = path.join(root, "zh", "stories");
  const out: { slug: string; bible: z.output<typeof StoryBible> }[] = [];
  for (const slug of fs.readdirSync(dir)) {
    const file = path.join(dir, slug, "bible.json");
    if (!fs.existsSync(file)) continue;
    const r = StoryBible.safeParse(readJson(file));
    if (!r.success) { console.warn(`skip ${slug}: ${r.error.issues[0]?.path.join(".")}: ${r.error.issues[0]?.message}`); continue; }
    out.push({ slug, bible: r.data });
  }
  return out;
}

async function main() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  const stories = bibles();
  const patterns = z.array(Pattern).parse(readJson(path.join(root, "zh", "curriculum", "patterns.json")));
  const storyRows = stories.map(({ slug, bible }) => ({
    id: slug, slug, lang: bible.meta.lang, title: bible.meta.title.zh, theme_tags: bible.meta.themes, level_band: bible.meta.level,
    bible, status: bible.meta.status, updated_at: new Date().toISOString(),
  }));
  const characterRows = stories.flatMap(({ slug, bible }) => bible.cast.map((c) => ({
    id: `${slug}:${c.id}`, story_id: slug, name: c.name, bio: c.bio, speech_style: c.speechStyle, voice_id: c.voice.azureVoice ?? null, portrait_url: null, companion_skill: c.companionSkill ?? null,
  })));
  const patternRows = patterns.map((p) => ({
    id: p.id, pattern: p.pattern, level: Number(p.hsk) || null, meaning: p.meaning_en, usage_notes: p.usage_notes, register: p.register, examples: p.examples, data: p,
  }));
  console.log(`content: ${storyRows.length} stories, ${characterRows.length} characters, ${patternRows.length} patterns`);

  if (!url || !key) {
    console.log("No NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SECRET_KEY: nothing to sync (the app reads content from the repo in local-first mode).");
    return;
  }
  if (dry) { console.log("--dry-run: not writing."); return; }
  const sb = createClient(url, key, { auth: { persistSession: false } });
  const up = async (table: string, rows: Record<string, unknown>[]) => {
    for (let i = 0; i < rows.length; i += 200) {
      const { error } = await sb.from(table).upsert(rows.slice(i, i + 200), { onConflict: "id" });
      if (error) throw new Error(`${table}: ${error.message}`);
    }
    console.log(`upserted ${rows.length} ${table}`);
  };
  // Stories first: characters reference them.
  await up("stories", storyRows);
  await up("characters", characterRows);
  await up("patterns", patternRows);
}

main().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
