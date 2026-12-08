/**
 * Display labels for News Desk chips. The outlet type is a neutral fact about who owns
 * the outlet (spec 6.9: "note the outlet type neutrally"), so Ivan learns to read framing
 * without the app telling him what to think.
 */
import type { NewsItem } from "@/lib/schemas";

export const OUTLET_LABEL: Record<NewsItem["outletType"], string> = {
  state_media: "State media",
  commercial: "Commercial",
  international: "International",
  independent: "Independent",
};

export const OUTLET_HINT: Record<NewsItem["outletType"], string> = {
  state_media: "Owned by the Chinese state. Notice what is foregrounded and what is left out.",
  commercial: "A privately owned Chinese outlet. Usually closer to business and consumer angles.",
  international: "A foreign public or private broadcaster writing in Chinese for a global audience.",
  independent: "Not owned by a state or a large media group.",
};

export const TOPIC_LABEL: Record<NewsItem["topic"], string> = {
  business_tech: "Business & tech",
  china_us: "China–US",
  travel_culture: "Travel & culture",
  society: "Society",
  local: "Local",
};

/** Sample stories (mock mode) have no real original to link to. */
export function isSampleStory(item: Pick<NewsItem, "id">): boolean {
  return item.id.includes("sample-");
}
