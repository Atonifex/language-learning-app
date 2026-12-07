/**
 * POST /api/feedback/judge: micro feedback (spec 6.6 layer 1). Is this typed or
 * spoken answer acceptable? Fast path needs no AI; otherwise fast-tier Claude or the
 * rule-based mock. Response: JudgeResult with `mock: true` when mocked.
 * Higher rate limit than other routes because cards and games call it per answer.
 */
import { jsonRoute } from "@/server/http/route";
import { JudgeRequest } from "@/lib/feedback/client";
import { judge } from "@/server/feedback/engine";

export const POST = jsonRoute({ name: "feedback.judge", schema: JudgeRequest, perMinute: 90, maxBytes: 20_000 }, (body) => judge(body));
