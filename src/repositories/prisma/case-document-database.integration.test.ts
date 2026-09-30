import { PrismaPg } from "@prisma/adapter-pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { PrismaClient } from "@/generated/prisma/client";
import { PrismaCaseDocumentRepository } from "@/repositories/prisma/case-document-repository";

const enabled = process.env.RUN_DATABASE_INTEGRATION === "1";
const rlsEnabled = process.env.RUN_RLS_INTEGRATION === "1";
const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL ?? "postgresql://invalid/invalid" }),
});
const ids = {
  user: "98000000-0000-4000-8000-000000000001",
  other: "98000000-0000-4000-8000-000000000002",
  case: "98000000-0000-4000-8000-000000000003",
  otherCase: "98000000-0000-4000-8000-000000000004",
};
const extracted = {
  originalName: "synthetic-lease.txt", mediaType: "text/plain", byteSize: 32,
  textHash: "9".repeat(64), extractedText: "Synthetic fixed rent clause for testing.",
};

describe.skipIf(!enabled)("Case document PostgreSQL integration", () => {
  beforeAll(async () => {
    await prisma.case.deleteMany({ where: { id: { in: [ids.case, ids.otherCase] } } });
    await prisma.case.createMany({ data: [
      { id: ids.case, userId: ids.user, title: "Synthetic attachment case" },
      { id: ids.otherCase, userId: ids.other, title: "Other synthetic case" },
    ] });
  });
  afterAll(async () => {
    await prisma.case.deleteMany({ where: { id: { in: [ids.case, ids.otherCase] } } });
    await prisma.$disconnect();
  });

  it("deduplicates extracted text per case and cascades on case deletion", async () => {
    const repository = new PrismaCaseDocumentRepository(prisma);
    const first = await repository.saveOwned(ids.user, ids.case, extracted);
    const second = await repository.saveOwned(ids.user, ids.case, extracted);
    expect(first?.id).toBe(second?.id);
    await prisma.case.delete({ where: { id: ids.case } });
    expect(await prisma.caseDocument.count({ where: { caseId: ids.case } })).toBe(0);
    await prisma.case.create({ data: { id: ids.case, userId: ids.user, title: "Synthetic attachment case" } });
  });

  it.runIf(rlsEnabled)("allows the owner and hides rows from another authenticated role", async () => {
    await new PrismaCaseDocumentRepository(prisma).saveOwned(ids.user, ids.case, extracted);
    await prisma.$executeRaw`
      DO $$ BEGIN CREATE ROLE case_document_rls_test NOLOGIN;
      EXCEPTION WHEN duplicate_object THEN NULL; END $$
    `;
    await prisma.$executeRaw`
      DO $$ BEGIN EXECUTE format('GRANT case_document_rls_test TO %I', current_user); END $$
    `;
    await prisma.$executeRaw`GRANT USAGE ON SCHEMA public, auth TO case_document_rls_test`;
    await prisma.$executeRaw`GRANT SELECT ON "Case", "CaseDocument" TO case_document_rls_test`;
    const countAs = (userId: string) => prisma.$transaction(async (transaction) => {
      await transaction.$executeRaw`SET LOCAL ROLE case_document_rls_test`;
      await transaction.$executeRaw`SELECT set_config('request.jwt.claim.sub', ${userId}, true)`;
      const rows = await transaction.$queryRaw<Array<{ count: number }>>`SELECT count(*)::int AS count FROM "CaseDocument"`;
      return rows[0]!.count;
    });
    expect(await countAs(ids.user)).toBe(1);
    expect(await countAs(ids.other)).toBe(0);
  });
});
