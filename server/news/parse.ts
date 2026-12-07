/**
 * RSS 2.0, RSS 1.0 (RDF) and Atom parsing with fast-xml-parser. Returns cleaned
 * RawStory candidates; anything malformed is skipped rather than failing the feed.
 *
 * Safety: entity processing is off in the XML parser (no DOCTYPE entity expansion,
 * so no "billion laughs"); we decode the standard HTML entities ourselves in
 * text.ts, and every string goes through sanitizeFeedText before use.
 */
import { XMLParser } from "fast-xml-parser";
import type { FeedSource } from "./sources";
import { toRawStory, type RawStory } from "./text";

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "@_",
  processEntities: false,
  htmlEntities: false,
  // Keep CDATA merged into the text node; that's where most feeds put HTML.
  parseTagValue: false,
  trimValues: true,
});

type Node = Record<string, unknown>;

function asArray<T>(v: T | T[] | undefined | null): T[] {
  if (v == null) return [];
  return Array.isArray(v) ? v : [v];
}

/** Text content of a node that may be a string, a number or { "#text": … }. */
function text(v: unknown): string {
  if (v == null) return "";
  if (typeof v === "string" || typeof v === "number") return String(v);
  if (Array.isArray(v)) return text(v[0]);
  if (typeof v === "object") {
    const o = v as Node;
    if ("#text" in o) return text(o["#text"]);
  }
  return "";
}

/** Atom <link href> (prefers rel="alternate"), RSS <link>text</link>, or <guid isPermaLink>. */
function linkOf(item: Node): string {
  const links = asArray(item.link as unknown);
  for (const l of links) {
    if (typeof l === "string") return l;
    if (l && typeof l === "object") {
      const o = l as Node;
      const rel = String(o["@_rel"] ?? "alternate");
      if (typeof o["@_href"] === "string" && rel === "alternate") return o["@_href"];
      if (o["#text"]) return text(o);
    }
  }
  const first = links[0] as Node | undefined;
  if (first && typeof first === "object" && typeof first["@_href"] === "string") return first["@_href"];
  const guid = item.guid as unknown;
  const g = text(guid);
  return /^https?:\/\//.test(g) ? g : String(item["@_rdf:about"] ?? "");
}

export function parseFeed(xml: string, source: FeedSource): RawStory[] {
  let doc: Node;
  try {
    doc = parser.parse(xml) as Node;
  } catch {
    return [];
  }
  const rss = doc.rss as Node | undefined;
  const rdf = doc["rdf:RDF"] as Node | undefined;
  const feed = doc.feed as Node | undefined;
  const items: Node[] = rss
    ? asArray((rss.channel as Node | undefined)?.item as Node | Node[] | undefined)
    : rdf
      ? asArray(rdf.item as Node | Node[] | undefined)
      : feed
        ? asArray(feed.entry as Node | Node[] | undefined)
        : [];
  const out: RawStory[] = [];
  for (const it of items.slice(0, 80)) {
    const story = toRawStory(source, {
      title: text(it.title),
      link: linkOf(it),
      // Prefer the short summary over full content: we only ever keep 2 sentences.
      description: text(it.description) || text(it.summary) || text(it["content:encoded"]) || text(it.content),
      published: text(it.pubDate) || text(it["dc:date"]) || text(it.published) || text(it.updated),
    });
    if (story) out.push(story);
  }
  return out;
}
