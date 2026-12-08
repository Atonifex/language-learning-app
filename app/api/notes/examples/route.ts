/**
 * POST /api/notes/examples → 2 example sentences per word (≤ 10 words per call).
 * Called in the background by Sort the Pile and the cards hub (lib/pleco/examples.ts),
 * so triage never waits on it.
 */
import { jsonRoute } from "@/server/http/route";
import { ExamplesRequest } from "@/lib/srs/api-schemas";
import { generateExamples } from "@/server/cards/examples";

export const POST = jsonRoute({ name: "notes.examples", schema: ExamplesRequest, perMinute: 20 }, (body) => generateExamples(body));
