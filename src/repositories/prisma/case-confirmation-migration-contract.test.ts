import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

const migration = readFileSync(
  join(
    process.cwd(),
    "prisma/migrations/20260928010000_case_profile_confirmation/migration.sql",
  ),
  "utf8",
);

describe("case profile confirmation migration contract", () => {
  it("adds nullable confirmation provenance without rewriting case status", () => {
    expect(migration).toContain('ADD COLUMN "confirmedAt" TIMESTAMPTZ(6)');
    expect(migration).toContain('ADD COLUMN "confirmedHash" TEXT');
    expect(migration).not.toContain('UPDATE "Case"');
  });
});
