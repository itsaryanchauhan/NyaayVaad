import { CaseStatus, MessageRole } from "@/generated/prisma/enums";
import { getPrisma } from "@/lib/db/prisma";
import type {
  CaseRepository,
  CaseStatusValue,
  MessageRoleValue,
} from "@/repositories/contracts";

export class PrismaCaseRepository implements CaseRepository {
  async listByUser(userId: string) {
    return getPrisma().case.findMany({
      where: { userId },
      orderBy: { updatedAt: "desc" },
    });
  }

  async create(userId: string, title: string) {
    return getPrisma().case.create({
      data: {
        userId,
        title,
        profile: { create: {} },
      },
    });
  }

  async findOwnedById(userId: string, caseId: string) {
    return getPrisma().case.findFirst({
      where: { id: caseId, userId },
      include: { profile: true },
    });
  }

  async getProfileOwned(userId: string, caseId: string) {
    return getPrisma().caseProfile.findFirst({
      where: { caseId, case: { userId } },
    });
  }

  async listMessagesOwned(userId: string, caseId: string) {
    return getPrisma().message.findMany({
      where: { caseId, case: { userId } },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    });
  }

  async saveMessageOwned(
    userId: string,
    caseId: string,
    input: {
      role: MessageRoleValue;
      content: string;
      provider?: string;
      model?: string;
    },
  ) {
    return getPrisma().$transaction(async (transaction) => {
      const ownedCase = await transaction.case.findFirst({
        where: { id: caseId, userId },
        select: { id: true },
      });
      if (!ownedCase) throw new Error("OWNED_CASE_NOT_FOUND");
      return transaction.message.create({
        data: {
          caseId,
          role: input.role === "USER" ? MessageRole.USER : MessageRole.ASSISTANT,
          content: input.content,
          provider: input.provider,
          model: input.model,
        },
      });
    });
  }

  async updateProfileAndStatusOwned(
    userId: string,
    caseId: string,
    profile: Parameters<CaseRepository["updateProfileAndStatusOwned"]>[2],
    status: CaseStatusValue,
  ) {
    return getPrisma().$transaction(async (transaction) => {
      const ownedCase = await transaction.case.findFirst({
        where: { id: caseId, userId },
        select: { id: true },
      });
      if (!ownedCase) throw new Error("OWNED_CASE_NOT_FOUND");

      const updatedProfiles = await transaction.caseProfile.updateMany({
        where: { caseId, case: { userId } },
        data: profile,
      });
      const updatedCases = await transaction.case.updateMany({
        where: { id: caseId, userId },
        data: { status: CaseStatus[status] },
      });
      if (updatedProfiles.count !== 1 || updatedCases.count !== 1) {
        throw new Error("OWNED_CASE_NOT_FOUND");
      }
      const updated = await transaction.caseProfile.findFirst({
        where: { caseId, case: { userId } },
      });
      if (!updated) throw new Error("OWNED_CASE_NOT_FOUND");
      return updated;
    });
  }

  async getSummaryOwned(userId: string, caseId: string) {
    return getPrisma().conversationSummary.findFirst({
      where: { caseId, case: { userId } },
    });
  }

  async getMessagesAfterOwned(
    userId: string,
    caseId: string,
    afterMessageId: string | null,
  ) {
    let checkpoint: { createdAt: Date; id: string } | null = null;
    if (afterMessageId) {
      checkpoint = await getPrisma().message.findFirst({
        where: { id: afterMessageId, caseId, case: { userId } },
        select: { createdAt: true, id: true },
      });
    }

    return getPrisma().message.findMany({
      where: {
        caseId,
        case: { userId },
        ...(checkpoint
          ? {
              OR: [
                { createdAt: { gt: checkpoint.createdAt } },
                { createdAt: checkpoint.createdAt, id: { gt: checkpoint.id } },
              ],
            }
          : {}),
      },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    });
  }

  async upsertSummaryOwned(
    userId: string,
    caseId: string,
    summary: string,
    summarizedUntilMessageId: string,
  ) {
    return getPrisma().$transaction(async (transaction) => {
      const ownedCase = await transaction.case.findFirst({
        where: { id: caseId, userId },
        select: { id: true },
      });
      if (!ownedCase) throw new Error("OWNED_CASE_NOT_FOUND");

      const existing = await transaction.conversationSummary.findFirst({
        where: { caseId, case: { userId } },
        select: { id: true },
      });
      if (existing) {
        await transaction.conversationSummary.updateMany({
          where: { id: existing.id, case: { userId } },
          data: { summary, summarizedUntilMessageId },
        });
      } else {
        await transaction.conversationSummary.create({
          data: { caseId, summary, summarizedUntilMessageId },
        });
      }
      const updated = await transaction.conversationSummary.findFirst({
        where: { caseId, case: { userId } },
      });
      if (!updated) throw new Error("OWNED_CASE_NOT_FOUND");
      return updated;
    });
  }
}
