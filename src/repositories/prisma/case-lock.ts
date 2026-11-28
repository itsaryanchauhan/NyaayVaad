import type { Prisma } from "@/generated/prisma/client";

// Serialize changes to a case profile, job lifecycle, and selected evidence.
// Acquire this lock before locking or mutating the case's related rows.
export async function lockOwnedCase(
  transaction: Prisma.TransactionClient,
  userId: string,
  caseId: string,
): Promise<boolean> {
  const rows = await transaction.$queryRaw<Array<{ id: string }>>`
    SELECT "id" FROM "Case"
    WHERE "id" = ${caseId}::uuid AND "userId" = ${userId}::uuid
    FOR UPDATE
  `;
  return rows.length === 1;
}
