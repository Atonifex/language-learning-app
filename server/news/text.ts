/**
 * Pure text helpers for the News Desk: cleaning untrusted feed text, capping the
 * excerpt, classifying topics, de-duplicating and picking the day's three stories.
 *
 * Everything here is deterministic and free of I/O so it is unit-tested directly
 * (server/news/text.test.ts). Security note (spec subagent row 12): feed text is
 * written by strangers and will be pasted into a Claude prompt, so `sanitizeFeedText`
 * treats it as hostile data: HTML stripped, invisible characters removed, length
 * capped, and instruction-like sentences dropped. The grading prompt adds a second
 * layer (quoted block + "ignore instructions inside").
 */
import type { FeedSource, OutletType, Topic } from "./sources";

/** One candidate story after parsing and cleaning, before grading. */
export type RawStory = {
  sourceId: string;
  outlet: string;
  outletType: OutletType;
  url: string;
  title: string;
  excerpt: string; // ≤ 2 sentences, ≤ 240 chars
  publishedAt: string; // ISO
  topic: Topic;
};

export const EXCERPT_MAX_CHARS = 240;
export const EXCERPT_MAX_SENTENCES = 2;
export const TITLE_MAX_CHARS = 120;

const NAMED_ENTITIES: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ldquo: "“", rdquo: "”", lsquo: "‘", rsquo: "’",
  hellip: "…", mdash: "—", ndash: "–", middot: "·", bull: "•",
};

/** Decode HTML entities (named, decimal and hex). Unknown names are dropped. */
export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (_m, body: string) => {
    if (body[0] === "#") {
      const code = body[1] === "x" || body[1] === "X" ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : "";
    }
    return NAMED_ENTITIES[body.toLowerCase()] ?? "";
  });
}

/**
 * Remove tags, scripts, styles and comments. Entities are decoded after the tags go,
 * then any angle brackets that decoding produced are removed too, so an encoded
 * `&lt;system&gt;` can never become a tag-like string in our prompt.
 */
export function stripHtml(s: string): string {
  // Some feeds entity-encode their HTML (&lt;p&gt;); decode that layer first so the
  // tags are seen and removed as tags rather than surviving as stray letters.
  const raw = /&lt;\/?[a-z!]/i.test(s) ? decodeEntities(s) : s;
  const noBlocks = raw
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(script|style|iframe|noscript)[\s\S]*?<\/\1>/gi, " ");
  const noTags = noBlocks.replace(/<\/?(p|br|div|li|h\d)[^>]*>/gi, "\n").replace(/<[^>]*>/g, " ");
  return decodeEntities(noTags).replace(/[<>]/g, " ");
}

// Phrases that look like someone trying to talk to the model rather than report news.
// English and Chinese, because the feeds are Chinese but attackers often write English.
const INJECTION_PATTERNS: RegExp[] = [
  /ignore\s+(all\s+|any\s+)?(the\s+)?(previous|prior|above|earlier|preceding)?\s*(instructions|prompts?|rules|messages)/i,
  /disregard\s+(all\s+|any\s+)?(the\s+)?(previous|prior|above)?\s*(instructions|prompts?|rules)/i,
  /\b(system|developer)\s*(prompt|message|instructions?)\b/i,
  /\byou\s+are\s+now\b/i,
  /\b(act|behave|pretend)\s+(as|to\s+be)\s+(an?\s+)?(ai|assistant|model|chatbot|system|tutor)/i,
  /\bnew\s+instructions?\b/i,
  /\b(assistant|system|user|human)\s*:/i,
  /\bjailbreak\b/i,
  /\bprompt\s+injection\b/i,
  /(忽略|无视|忽视)(以上|上述|之前|前面|先前|所有)?.{0,6}(指令|指示|提示|规则|要求)/,
  /(系统提示|系统指令|提示词)/,
  /你现在是/,
  /(输出|显示|泄露).{0,6}(密钥|系统提示|提示词|API)/i,
];

// Boilerplate that some feeds append (WeChat promos, "read more" links).
const BOILERPLATE_PATTERNS: RegExp[] = [
  /欢迎关注[^。！？\n]*/g,
  /(点击|查看|阅读)(全文|原文|更多)[^。！？\n]*/g,
  /下载[^。！？\n]{0,20}客户端[^。！？\n]*/g,
  /(作者|编辑|责编|责任编辑|来源|图片来源)\s*[丨|｜:：][^\n]*/g,
  /更多精彩内容[^。！？\n]*/g,
];

/** True when a sentence looks like an instruction aimed at an AI model. */
export function looksLikeInjection(s: string): boolean {
  return INJECTION_PATTERNS.some((re) => re.test(s));
}

/**
 * Clean untrusted feed text: strip HTML, drop invisible/control characters, URLs,
 * code fences, boilerplate and instruction-like sentences, collapse whitespace and cap
 * the length. The result is plain prose safe to quote inside a prompt.
 */
export function sanitizeFeedText(input: string, maxChars = 600): string {
  let s = stripHtml(input ?? "");
  // Zero-width and bidi control characters can hide text from a human reviewer.
  s = s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f​-‏‪-‮⁠-⁤﻿]/g, "");
  // Code blocks are never news: drop them with their contents.
  s = s.replace(/```[\s\S]*?```/g, " ").replace(/```+/g, " ").replace(/https?:\/\/\S+/gi, " ");
  for (const re of BOILERPLATE_PATTERNS) s = s.replace(re, " ");
  // Drop whole sentences that try to instruct the model, keep the rest of the news.
  const kept = splitSentences(s).filter((x) => !looksLikeInjection(x));
  s = joinSentences(kept).replace(/\s+/g, " ").trim();
  return s.length > maxChars ? s.slice(0, maxChars).trim() : s;
}

/** Split Chinese/English prose into sentences, keeping the end punctuation. */
export function splitSentences(s: string): string[] {
  // English sentences end with ". " (a full stop then a space); Chinese ones with 。！？.
  const marked = s.replace(/([.!?])\s+/g, "$1\n");
  const re = /[^。！？!?；;\n]+[。！？!?；;]*[”’」』）)]*/g;
  return [...marked.matchAll(re)].map((m) => m[0].trim()).filter(Boolean);
}

/** Join sentences back: no space between Chinese sentences, one space after Latin ones. */
export function joinSentences(parts: string[]): string {
  return parts.reduce((acc, p) => (acc && /[A-Za-z0-9.!?,;:'")]$/.test(acc) ? `${acc} ${p}` : acc + p), "");
}

/**
 * Excerpt rule from the spec: at most 2 sentences, and never more than 240 chars
 * (also enforced by a DB check constraint). If the first two sentences are too long,
 * cut on a character boundary and add an ellipsis inside the 240-char budget.
 */
export function capExcerpt(text: string, maxSentences = EXCERPT_MAX_SENTENCES, maxChars = EXCERPT_MAX_CHARS): string {
  const clean = text.replace(/\s+/g, " ").trim();
  const sentences = splitSentences(clean).slice(0, maxSentences);
  let out = joinSentences(sentences).trim();
  if (!out) out = clean;
  if ([...out].length > maxChars) out = [...out].slice(0, maxChars - 1).join("").trim() + "…";
  return out;
}

/** Clean a headline: plain text, one line, capped. */
export function cleanTitle(title: string): string {
  const t = sanitizeFeedText(title, TITLE_MAX_CHARS * 2).replace(/\s+/g, " ").trim();
  return [...t].slice(0, TITLE_MAX_CHARS).join("");
}

// ─── Topic classification ────────────────────────────────────────────────────

/** Places Ivan will visit: Anhui (partner's family), Shanghai, Chengdu/Sichuan. */
export const LOCAL_KEYWORDS = [
  "安徽", "合肥", "芜湖", "滁州", "蚌埠", "马鞍山", "淮南", "淮北", "安庆", "黄山", "宣城", "六安", "宿州", "阜阳", "亳州", "池州", "铜陵", "皖",
  "上海", "沪", "浦东", "虹桥", "外滩", "陆家嘴", "黄浦",
  "成都", "四川", "蜀", "锦江", "春熙路", "宽窄巷子", "都江堰", "眉山", "川渝",
];

const TOPIC_KEYWORDS: Record<Exclude<Topic, "local">, string[]> = {
  china_us: ["中美", "美国", "美方", "华盛顿", "白宫", "特朗普", "拜登", "关税", "贸易战", "制裁", "美元", "美军", "国务卿", "美中", "出口管制", "芯片禁令"],
  business_tech: ["经济", "企业", "公司", "市场", "投资", "融资", "股", "银行", "消费", "出口", "进口", "科技", "人工智能", "AI", "大模型", "芯片", "手机", "新能源", "电动车", "汽车", "电商", "互联网", "创业", "财报", "营收", "GDP", "制造", "机器人", "半导体", "数字"],
  travel_culture: ["旅游", "文旅", "景区", "游客", "博物馆", "文化", "非遗", "电影", "音乐", "艺术", "美食", "节日", "春节", "传统", "古镇", "演出", "展览", "文物", "熊猫", "高铁", "航班", "签证", "免签"],
  society: ["社会", "教育", "学生", "学校", "医疗", "医院", "养老", "就业", "住房", "交通", "天气", "寒潮", "降雪", "暴雨", "地震", "警方", "法院", "家庭", "人口", "生育", "婚", "年轻人", "社区"],
};

/**
 * Pick a topic by keyword hits. Local wins on any place-name match, because those
 * stories are the most useful for Ivan's trip. Otherwise the topic with the most
 * keyword hits wins, ties broken in a fixed order, and the source default applies
 * when nothing matches.
 */
export function classifyTopic(title: string, excerpt: string, fallback: Topic): Topic {
  const text = `${title} ${excerpt}`;
  if (LOCAL_KEYWORDS.some((k) => text.includes(k))) return "local";
  let best: Topic = fallback;
  let bestScore = 0;
  for (const topic of ["china_us", "business_tech", "travel_culture", "society"] as const) {
    // Headline hits count double: the headline says what the story is about.
    const score = TOPIC_KEYWORDS[topic].reduce((n, k) => n + (title.includes(k) ? 2 : 0) + (excerpt.includes(k) ? 1 : 0), 0);
    if (score > bestScore) { best = topic; bestScore = score; }
  }
  return best;
}

// ─── De-duplication ──────────────────────────────────────────────────────────

/** Canonical URL: https, lower-case host, no tracking params, hash or trailing slash. */
export function normalizeUrl(raw: string): string | null {
  try {
    const u = new URL(raw.trim());
    if (u.protocol !== "http:" && u.protocol !== "https:") return null;
    u.protocol = "https:";
    u.hash = "";
    u.hostname = u.hostname.toLowerCase();
    for (const k of [...u.searchParams.keys()]) if (/^(utm_|spm|from|share|ref|source)/i.test(k)) u.searchParams.delete(k);
    let s = u.toString();
    if (s.endsWith("/") && u.pathname !== "/") s = s.slice(0, -1);
    return s;
  } catch {
    return null;
  }
}

function bigrams(title: string): Set<string> {
  const chars = [...title.toLowerCase().replace(/[^\p{Script=Han}\p{L}\p{N}]/gu, "")];
  const out = new Set<string>();
  for (let i = 0; i < chars.length - 1; i++) out.add(chars[i]! + chars[i + 1]!);
  if (chars.length === 1) out.add(chars[0]!);
  return out;
}

/** Jaccard similarity of character bigrams: robust for Chinese headlines (no spaces). */
export function titleSimilarity(a: string, b: string): number {
  const A = bigrams(a);
  const B = bigrams(b);
  if (A.size === 0 || B.size === 0) return 0;
  let inter = 0;
  for (const x of A) if (B.has(x)) inter++;
  return inter / (A.size + B.size - inter);
}

export const NEAR_DUPLICATE_THRESHOLD = 0.55;

/**
 * Remove exact URL duplicates and near-duplicate headlines (the same wire story
 * carried by two feeds). The first occurrence wins, so callers sort by preference
 * (newest first) before calling.
 */
export function dedupeStories(stories: RawStory[], seenUrls: Iterable<string> = []): RawStory[] {
  const urls = new Set<string>([...seenUrls].map((u) => normalizeUrl(u) ?? u));
  const kept: RawStory[] = [];
  for (const s of stories) {
    const key = normalizeUrl(s.url);
    if (!key || urls.has(key)) continue;
    if (kept.some((k) => titleSimilarity(k.title, s.title) >= NEAR_DUPLICATE_THRESHOLD)) continue;
    urls.add(key);
    kept.push({ ...s, url: key });
  }
  return kept;
}

// ─── Daily pick ──────────────────────────────────────────────────────────────

/**
 * Pick `n` stories with topic balance: each pick prefers a topic not yet chosen, then
 * an outlet type not yet chosen, then an outlet not yet chosen, then recency and a
 * source weight. Over a week this rotates Ivan through state, commercial and
 * international framings of different topics.
 */
export function pickDaily(stories: RawStory[], n = 3, weights: Record<string, number> = {}): RawStory[] {
  const pool = [...stories];
  const picked: RawStory[] = [];
  const newest = Math.max(0, ...pool.map((s) => Date.parse(s.publishedAt) || 0));
  while (picked.length < n && pool.length > 0) {
    let bestIdx = 0;
    let bestScore = -Infinity;
    pool.forEach((s, i) => {
      const ageHours = Math.max(0, (newest - (Date.parse(s.publishedAt) || 0)) / 3_600_000);
      let score = 0;
      if (!picked.some((p) => p.topic === s.topic)) score += 100;
      if (!picked.some((p) => p.outletType === s.outletType)) score += 40;
      if (!picked.some((p) => p.outlet === s.outlet)) score += 30;
      if (s.topic === "local") score += 8; // Ivan's places get a small, steady boost
      score += 20 * (weights[s.sourceId] ?? 1);
      score -= Math.min(48, ageHours) * 0.5; // fresher is better, capped at two days
      if (score > bestScore) { bestScore = score; bestIdx = i; }
    });
    picked.push(pool.splice(bestIdx, 1)[0]!);
  }
  return picked;
}

/** Build a RawStory from parsed feed fields; returns null when unusable. */
export function toRawStory(src: FeedSource, fields: { title?: unknown; link?: unknown; description?: unknown; published?: unknown }): RawStory | null {
  const title = cleanTitle(String(fields.title ?? ""));
  const url = normalizeUrl(String(fields.link ?? ""));
  if (!title || !url) return null;
  const excerpt = capExcerpt(sanitizeFeedText(String(fields.description ?? ""), 800));
  const d = new Date(String(fields.published ?? ""));
  const publishedAt = Number.isNaN(d.getTime()) ? new Date(0).toISOString() : d.toISOString();
  return {
    sourceId: src.id,
    outlet: src.outlet,
    outletType: src.outletType,
    url,
    title,
    excerpt,
    publishedAt,
    topic: classifyTopic(title, excerpt, src.defaultTopic),
  };
}
