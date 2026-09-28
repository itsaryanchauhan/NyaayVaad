import { describe, expect, it, vi } from "vitest";

import { PrismaReportRepository } from "@/repositories/prisma/report-repository";

describe("PrismaReportRepository", () => {
  it("does not start a report for a zero-evidence research result", async () => {
    const create = vi.fn();
    const transactionClient = {
      case: {
        findFirst: vi.fn(async () => ({
          status: "RESEARCH_COMPLETE",
          reportJob: null,
          researchResult: { id: "result-1", evidenceCount: 0 },
        })),
      },
      reportJob: { create },
    };
    const prisma = {
      $transaction: (work: (client: typeof transactionClient) => unknown) => work(transactionClient),
    };

    await expect(new PrismaReportRepository(prisma as never).startOwned("user-1", "case-1"))
      .resolves.toEqual({ outcome: "NOT_READY" });
    expect(create).not.toHaveBeenCalled();
  });
});
