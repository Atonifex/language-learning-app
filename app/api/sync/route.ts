/**
 * Receives queued local writes and upserts them into Supabase as the signed-in user
 * (RLS enforces ownership). Each local row is mapped to its server columns by
 * server/db/mappers.ts. Without Supabase or a session it answers mode "local" and
 * the client keeps its queue.
 */
import { z } from "zod";
import { jsonRoute } from "@/server/http/route";
import { getServerClient, getUserId } from "@/server/db/supabase";
import { mapRow, SERVER_TABLE, type LocalTable } from "@/server/db/mappers";

const Body = z.object({
  ops: z.array(z.object({
    table: z.enum(Object.keys(SERVER_TABLE) as [LocalTable, ...LocalTable[]]),
    op: z.enum(["upsert", "delete"]),
    row: z.record(z.string(), z.unknown()),
  })).max(500),
});

export const POST = jsonRoute({ name: "sync", schema: Body, perMinute: 60, maxBytes: 2_000_000 }, async ({ ops }) => {
  const userId = await getUserId();
  const sb = await getServerClient();
  if (!userId || !sb) return { mode: "local" as const };
  // Group by table so each table is one round-trip.
  const byTable = new Map<LocalTable, Record<string, unknown>[]>();
  for (const op of ops) {
    if (op.op !== "upsert") continue;
    const list = byTable.get(op.table) ?? [];
    list.push(mapRow(op.table, op.row, userId));
    byTable.set(op.table, list);
  }
  for (const [table, rows] of byTable) {
    const { error } = await sb.from(SERVER_TABLE[table]).upsert(rows);
    if (error) throw new Error(`sync ${table}: ${error.code ?? "error"}`);
  }
  return { mode: "synced" as const, count: ops.length };
});
