/**
 * Deep-fills {partnerName}/{learnerName} in every string of a game config, so
 * authored content stays personal in stories and the Arcade alike. Kept apart from
 * the registry so it can be unit-tested without loading the game components.
 */
import { fillNames } from "@/lib/story/playable";

export function personalizeConfig<T>(v: T, names: { partnerName: string; learnerName: string }): T {
  if (typeof v === "string") return fillNames(v, names) as T;
  if (Array.isArray(v)) return v.map((x) => personalizeConfig(x, names)) as T;
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, personalizeConfig(x, names)])) as T;
  return v;
}
