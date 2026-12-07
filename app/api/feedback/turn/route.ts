/**
 * POST /api/feedback/turn: per-line feedback in a scene (spec 6.6 layer 2): verdict
 * chip, ≤ 3 items, specific praise, in-character recast, register meter. Called
 * asynchronously by the scene so the conversation never waits on it.
 */
import { jsonRoute } from "@/server/http/route";
import { TurnRequest } from "@/lib/feedback/client";
import { turn } from "@/server/feedback/engine";

export const POST = jsonRoute({ name: "feedback.turn", schema: TurnRequest, perMinute: 60, maxBytes: 20_000 }, (body) => turn(body));
