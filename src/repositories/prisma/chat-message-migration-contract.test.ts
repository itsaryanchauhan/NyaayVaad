import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

const migrationPath = join(
  process.cwd(),
  "prisma/migrations/20260926010000_chat_delivery_recovery/migration.sql",
);

describe("chat delivery recovery migration", () => {
  it("adds nullable request and reply linkage columns without rewriting historical rows", () => {
    const migration = readFileSync(migrationPath, "utf8");

    expect(migration).toContain('ADD COLUMN "clientRequestId" TEXT');
    expect(migration).toContain('ADD COLUMN "inReplyToMessageId" UUID');
    expect(migration).not.toContain('"clientRequestId" TEXT NOT NULL');
    expect(migration).not.toContain('"inReplyToMessageId" UUID NOT NULL');
    expect(migration).not.toMatch(/ALTER COLUMN "(?:clientRequestId|inReplyToMessageId)" SET NOT NULL/);
  });

  it("enforces case-scoped send idempotency and one assistant reply per user message", () => {
    const migration = readFileSync(migrationPath, "utf8");

    expect(migration).toMatch(
      /CREATE UNIQUE INDEX "Message_caseId_clientRequestId_key"\s+ON "Message"\("caseId", "clientRequestId"\)/,
    );
    expect(migration).toMatch(
      /CREATE UNIQUE INDEX "Message_inReplyToMessageId_key"\s+ON "Message"\("inReplyToMessageId"\)/,
    );
    expect(migration).toMatch(
      /FOREIGN KEY \("inReplyToMessageId"\) REFERENCES "Message"\("id"\)\s+ON DELETE SET NULL ON UPDATE CASCADE/,
    );
  });
});
