import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";

describe("case document migration", () => {
  it("enforces canonical per-case text identity, cascades, and owner RLS", async () => {
    const sql = await readFile(
      new URL("../../../prisma/migrations/20260928020000_case_documents/migration.sql", import.meta.url),
      "utf8",
    );
    expect(sql).toContain('CREATE UNIQUE INDEX "CaseDocument_caseId_textHash_key"');
    expect(sql).toContain('ON DELETE CASCADE');
    expect(sql).toContain('ALTER TABLE "CaseDocument" ENABLE ROW LEVEL SECURITY');
    expect(sql).toContain('c."userId" = auth.uid()::text');
  });
});
