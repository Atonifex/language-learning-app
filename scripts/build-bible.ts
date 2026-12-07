/**
 * Assembles a story bible from parts so writers can author one act at a time:
 *   content/zh/stories/<slug>/src/meta.json   → everything except `acts`
 *   content/zh/stories/<slug>/src/act-1.json … act-5.json → one Act object each
 * Output: content/zh/stories/<slug>/bible.json (the file the app and validator read).
 *
 * Why: a 14-chapter story with scripted Chinese lines is far too large to edit as one
 * JSON blob; per-act files keep diffs reviewable and edits safe.
 *
 * Usage: npx tsx scripts/build-bible.ts <slug>   (or no slug to rebuild all)
 */
import fs from "node:fs";
import path from "node:path";

const storiesDir = path.resolve(import.meta.dirname, "..", "content", "zh", "stories");
const target = process.argv[2];
const slugs = target ? [target] : fs.readdirSync(storiesDir).filter((s) => fs.existsSync(path.join(storiesDir, s, "src", "meta.json")));

for (const slug of slugs) {
  const src = path.join(storiesDir, slug, "src");
  const meta = JSON.parse(fs.readFileSync(path.join(src, "meta.json"), "utf8")) as Record<string, unknown>;
  const acts = [1, 2, 3, 4, 5]
    .map((n) => path.join(src, `act-${n}.json`))
    .filter((f) => fs.existsSync(f))
    .map((f) => JSON.parse(fs.readFileSync(f, "utf8")) as unknown);
  const bible = { ...meta, acts };
  fs.writeFileSync(path.join(storiesDir, slug, "bible.json"), JSON.stringify(bible, null, 2) + "\n");
  console.log(`built ${slug}: ${acts.length} acts`);
}
