import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { EMBEDDING_DIMENSIONS } from "@/ai/embeddings/constants";

describe("pgvector schema compatibility", () => {
  it("keeps the migration dimension aligned with the embedding provider constant", () => {
    const migration = readFileSync(
      new URL(
        "../../../prisma/migrations/20260925000000_milestone_2_research/migration.sql",
        import.meta.url,
      ),
      "utf8",
    );

    expect(migration).toContain(`"embedding" vector(${EMBEDDING_DIMENSIONS})`);
  });
});
