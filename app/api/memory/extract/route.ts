/**
 * POST /api/memory/extract → facts about Ivan from a finished scene or Free Talk,
 * plus a relationship delta and mood. The client merges them into IndexedDB memory
 * (lib/memory/store.ts) with Chinese-aware dedupe.
 */
import { z } from "zod";
import { jsonRoute } from "@/server/http/route";
import { SceneLine } from "@/lib/story/types";
import { extractMemory } from "@/server/story/memory-extract";

const Body = z.object({
  characterName: z.string().max(40),
  transcript: z.array(SceneLine).min(1).max(80),
  existingFacts: z.array(z.string().max(140)).max(12).default([]),
  success: z.boolean().optional(),
});

export const POST = jsonRoute({ name: "memory.extract", schema: Body, perMinute: 15, maxBytes: 200_000 }, async (b) => extractMemory(b));
