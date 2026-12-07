/**
 * POST /api/feedback/report: the Upgrade Report at the end of a scene or session
 * (spec 6.6 layer 4): ≤ 3 priorities (said → corrected → native → B2), one specific
 * "did well", register meter, structures used. Strong tier, so a tighter rate limit.
 */
import { jsonRoute } from "@/server/http/route";
import { ReportRequest } from "@/lib/feedback/client";
import { report } from "@/server/feedback/engine";

export const POST = jsonRoute({ name: "feedback.report", schema: ReportRequest, perMinute: 12, maxBytes: 60_000 }, (body) => report(body));
