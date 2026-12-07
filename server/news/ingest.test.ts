// Tests for feed parsing (RSS 2.0, RDF, Atom), byte caps, charset decoding and the
// full ingest pipeline with a stubbed fetch (no network in unit tests).
import { describe, expect, it } from "vitest";
import { parseFeed } from "./parse";
import { decodeFeed, ingest, readCapped, type FetchFn } from "./ingest";
import type { FeedSource } from "./sources";

const src = (id: string, outletType: FeedSource["outletType"] = "commercial"): FeedSource => ({ id, outlet: id.toUpperCase(), outletType, url: `https://${id}.test/feed`, defaultTopic: "society" });

const RSS = (items: string) => `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>T</title>${items}</channel></rss>`;
const item = (title: string, link: string, desc: string, date = "Mon, 07 Dec 2026 10:00:00 +0800") =>
  `<item><title><![CDATA[${title}]]></title><link>${link}</link><description><![CDATA[${desc}]]></description><pubDate>${date}</pubDate></item>`;

describe("parseFeed", () => {
  it("parses RSS 2.0 with CDATA and HTML descriptions", () => {
    const out = parseFeed(RSS(item("合肥地铁新线开通", "https://a.test/1", "<p>第一句。第二句。第三句。</p>")), src("a"));
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ title: "合肥地铁新线开通", url: "https://a.test/1", excerpt: "第一句。第二句。", topic: "local" });
  });
  it("parses RDF (RSS 1.0) with dc:date", () => {
    const xml = `<?xml version="1.0"?><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#" xmlns="http://purl.org/rss/1.0/" xmlns:dc="http://purl.org/dc/elements/1.1/"><item rdf:about="https://dw.test/a"><title>中美贸易谈判</title><link>https://dw.test/a</link><description>美方宣布关税调整。</description><dc:date>2026-12-07T12:43:00Z</dc:date></item></rdf:RDF>`;
    const out = parseFeed(xml, src("dw", "international"));
    expect(out[0]).toMatchObject({ topic: "china_us", publishedAt: "2026-12-07T12:43:00.000Z" });
  });
  it("parses Atom with link href", () => {
    const xml = `<feed xmlns="http://www.w3.org/2005/Atom"><entry><title type="html">博物馆新展</title><link rel="alternate" href="https://atom.test/x"/><summary>非遗展览开幕。</summary><updated>2026-12-07T01:00:00Z</updated></entry></feed>`;
    expect(parseFeed(xml, src("atom"))[0]).toMatchObject({ url: "https://atom.test/x", topic: "travel_culture" });
  });
  it("returns [] for garbage and ignores entity bombs", () => {
    expect(parseFeed("not xml at all", src("x"))).toEqual([]);
    const bomb = `<?xml version="1.0"?><!DOCTYPE r [<!ENTITY a "aaaaaaaaaa"><!ENTITY b "&a;&a;&a;&a;&a;&a;&a;&a;">]><rss><channel>${item("&b;", "https://b.test/1", "&b;")}</channel></rss>`;
    const out = parseFeed(bomb, src("x"));
    expect(out.every((s) => s.title.length < 200)).toBe(true);
  });
});

describe("readCapped / decodeFeed", () => {
  it("rejects bodies over the byte cap", async () => {
    expect(await readCapped(new Response("x".repeat(100)), 50)).toBeNull();
    expect(await readCapped(new Response("x".repeat(10)), 50)).toHaveLength(10);
  });
  it("decodes GBK feeds from the XML declaration", () => {
    // "中文" in GBK is D6 D0 CE C4.
    const head = new TextEncoder().encode('<?xml version="1.0" encoding="GBK"?><t>');
    const bytes = new Uint8Array([...head, 0xd6, 0xd0, 0xce, 0xc4]);
    expect(decodeFeed(bytes, "text/xml")).toContain("中文");
  });
});

describe("ingest", () => {
  it("fetches all feeds, skips failures, dedupes and picks 3 balanced stories", async () => {
    const feeds: Record<string, string> = {
      "https://a.test/feed": RSS(item("国产大模型发布新版本", "https://a.test/1", "人工智能企业发布。") + item("国产大模型发布新版本了", "https://a.test/dup", "重复。")),
      "https://b.test/feed": RSS(item("中美贸易谈判重启", "https://b.test/1", "美方表示关税将调整。")),
      "https://c.test/feed": RSS(item("成都茶馆里的年轻人", "https://c.test/1", "成都的年轻人喜欢去茶馆。") + item("旧闻", "https://c.test/old", "旧。", "Mon, 01 Jan 2024 10:00:00 +0800")),
    };
    const fetchFn: FetchFn = async (url) => {
      if (url === "https://bad.test/feed") throw new Error("timeout");
      return new Response(feeds[url] ?? "", { status: feeds[url] ? 200 : 404 });
    };
    const r = await ingest({
      fetchFn,
      now: new Date("2026-12-07T12:00:00Z"),
      sources: [src("a"), src("b", "international"), src("c", "state_media"), src("bad")],
    });
    expect(r.sourcesFailed).toEqual(["bad"]);
    expect(r.candidates).toBe(3); // duplicate headline and 2024 story removed
    expect(r.picked.map((p) => p.topic).sort()).toEqual(["business_tech", "china_us", "local"]);
  });
});
