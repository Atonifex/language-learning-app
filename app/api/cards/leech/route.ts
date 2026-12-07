/**
 * POST /api/cards/leech → { mnemonic, example, storyHook } for a card he keeps failing.
 * Called from the leeches section of the cards hub.
 */
import { jsonRoute } from "@/server/http/route";
import { LeechRequest } from "@/lib/srs/api-schemas";
import { leechKit } from "@/server/cards/leech";

export const POST = jsonRoute({ name: "cards.leech", schema: LeechRequest, perMinute: 20 }, (body) => leechKit(body));
