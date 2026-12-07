/** coalesceOps keeps only the latest full-row upsert per primary key. */
import { describe, expect, it } from "vitest";
import { coalesceOps } from "./sync";

const key = (_t: string, row: Record<string, unknown>) => row.id ?? row.zh;

describe("coalesceOps", () => {
  it("keeps the last op per (table, key) in queue order", () => {
    const ops = [
      { seq: 1, table: "lexicon", op: "upsert" as const, row: { zh: "家", status: "triage" } },
      { seq: 2, table: "cards", op: "upsert" as const, row: { id: "c1", due: "a" } },
      { seq: 3, table: "lexicon", op: "upsert" as const, row: { zh: "家", status: "known" } },
      { seq: 4, table: "notes", op: "upsert" as const, row: { id: "c1" } }, // same id, other table
    ];
    const out = coalesceOps(ops, key);
    expect(out.map((o) => o.seq)).toEqual([2, 3, 4]);
    expect(out[1]!.row.status).toBe("known");
  });

  it("keeps rows with no primary key", () => {
    const ops = [{ seq: 1, table: "x", op: "upsert" as const, row: {} }, { seq: 2, table: "x", op: "upsert" as const, row: {} }];
    expect(coalesceOps(ops, key)).toHaveLength(2);
  });
});
