/**
 * News Desk feed list (spec 6.9). Chosen and verified in docs/news-sources.md: one
 * mainland state-media outlet with topical feeds (best for local Anhui / Shanghai /
 * Chengdu stories), two mainland commercial tech outlets and four international
 * Chinese-language services. `outletType` is shown neutrally in the app so Ivan learns
 * to read framing; it is a fact about ownership, not a judgement.
 *
 * Kept free of "server-only" so unit tests and the docs can import it.
 */
import type { NewsItem } from "@/lib/schemas";

export type OutletType = NewsItem["outletType"];
export type Topic = NewsItem["topic"];

export type FeedSource = {
  id: string;
  /** Display name shown on the story card. */
  outlet: string;
  outletType: OutletType;
  url: string;
  /** Topic used when keyword classification finds nothing better. */
  defaultTopic: Topic;
  /** Lower weight = picked less often when balancing (e.g. slow or flaky feeds). */
  weight?: number;
};

export const FEED_SOURCES: FeedSource[] = [
  { id: "chinanews-scroll", outlet: "中国新闻网", outletType: "state_media", url: "https://www.chinanews.com.cn/rss/scroll-news.xml", defaultTopic: "society" },
  { id: "chinanews-finance", outlet: "中国新闻网", outletType: "state_media", url: "https://www.chinanews.com.cn/rss/finance.xml", defaultTopic: "business_tech" },
  { id: "chinanews-culture", outlet: "中国新闻网", outletType: "state_media", url: "https://www.chinanews.com.cn/rss/culture.xml", defaultTopic: "travel_culture" },
  { id: "chinanews-society", outlet: "中国新闻网", outletType: "state_media", url: "https://www.chinanews.com.cn/rss/society.xml", defaultTopic: "society" },
  { id: "36kr", outlet: "36氪", outletType: "commercial", url: "https://www.36kr.com/feed", defaultTopic: "business_tech" },
  { id: "ifanr", outlet: "爱范儿", outletType: "commercial", url: "https://www.ifanr.com/feed", defaultTopic: "business_tech" },
  { id: "dw", outlet: "DW 中文", outletType: "international", url: "https://rss.dw.com/xml/rss-chi-all", defaultTopic: "china_us" },
  { id: "rfi", outlet: "RFI 华语", outletType: "international", url: "https://www.rfi.fr/cn/rss", defaultTopic: "china_us" },
  { id: "bbc", outlet: "BBC 中文", outletType: "international", url: "https://feeds.bbci.co.uk/zhongwen/simp/rss.xml", defaultTopic: "society", weight: 0.8 },
  { id: "ftchinese", outlet: "FT中文网", outletType: "international", url: "https://www.ftchinese.com/rss/news", defaultTopic: "business_tech", weight: 0.6 },
];
