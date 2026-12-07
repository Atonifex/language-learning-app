/**
 * POST /api/feedback/weekly: the Narrator's Weekly Report (spec 6.6 layer 5) from
 * aggregates the browser computes from its local error log. Rarely called, so the
 * rate limit is low.
 */
import { jsonRoute } from "@/server/http/route";
import { WeeklyRequest } from "@/lib/feedback/client";
import { weekly } from "@/server/feedback/engine";

export const POST = jsonRoute({ name: "feedback.weekly", schema: WeeklyRequest, perMinute: 6, maxBytes: 40_000 }, (body) => weekly(body));
