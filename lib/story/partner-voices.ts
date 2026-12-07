/**
 * Partner-voiced story lines (spec 6.10). Fetches, once per story, the lines his
 * partner recorded and returns a lookup from the line's raw Chinese text (as written
 * in the bible, before {partnerName} is filled) to a playable URL.
 *
 * Keyed by text rather than beat id because StoryLine renders lines from several beat
 * types; the partner recorder stores exactly that raw text as the sentence.
 */
import { useQuery } from "@tanstack/react-query";

type Voices = { voices: { sentence: string; url: string }[] };

export function usePartnerVoices(slug: string): Map<string, string> {
  const { data } = useQuery({
    queryKey: ["partner-voices", slug],
    queryFn: async (): Promise<Map<string, string>> => {
      try {
        const r = await fetch(`/api/partner/story-voices?story=${encodeURIComponent(slug)}`);
        if (!r.ok) return new Map();
        const j = (await r.json()) as Voices;
        return new Map(j.voices.map((v) => [v.sentence, v.url]));
      } catch {
        return new Map(); // offline: TTS covers every line anyway
      }
    },
    // Signed URLs live 1 h; refetch well before they expire.
    staleTime: 30 * 60_000,
    retry: false,
  });
  return data ?? EMPTY;
}

const EMPTY = new Map<string, string>();
