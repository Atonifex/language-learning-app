/**
 * POST /api/placement/speaking → skill estimate (fluency, grammar range, vocabulary,
 * register), a specific summary and up to 3 feedback items for the onboarding
 * speaking sample. Strong model when live; a deterministic, transcript-based mock
 * otherwise (server/placement/speaking.ts).
 */
import { jsonRoute } from "@/server/http/route";
import { rateSpeaking } from "@/server/placement/speaking";
import { SpeakingRequest } from "@/lib/placement/speaking";

export const POST = jsonRoute({ name: "placement.speaking", schema: SpeakingRequest, perMinute: 6, maxBytes: 20_000 }, (body) => rateSpeaking(body));
