import { CaseStatus, MessageRole } from "@/generated/prisma/enums";
import type { PrismaClient } from "@/generated/prisma/client";
import { getPrisma } from "@/lib/db/prisma";
import type {
  CaseRepository,
  CaseStatusValue,
  MessageRoleValue,
} from "@/repositories/contracts";

export class PrismaCaseRepository implements CaseRepository {
  constructor(private readonly prisma: PrismaClient = getPrisma()) {}

  async listByUser(userId: string) {
    return this.prisma.case.findMany({
      where: { userId },
      orderBy: { updatedAt: "desc" },
    });
  }

  async create(userId: string, title: string) {
    return this.prisma.case.create({
      data: {
        userId,
        title,
        profile: { create: {} },
      },
    });
  }

  async findOwnedById(userId: string, caseId: string) {
    return this.prisma.case.findFirst({
      where: { id: caseId, userId },
      include: { profile: true },
    });
  }

  async getProfileOwned(userId: string, caseId: string) {
    return this.prisma.caseProfile.findFirst({
      where: { caseId, case: { userId } },
    });
  }

  async listMessagesOwned(userId: string, caseId: string) {
    return this.prisma.message.findMany({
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
    return this.prisma.$transaction(async (transaction) => {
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

  async saveUserMessageOwned(
    userId: string,
    caseId: string,
    input: { content: string; clientRequestId: string },
  ) {
    try {
      const saved = await this.prisma.$transaction(async (transaction) => {
        const ownedCase = await transaction.case.findFirst({
          where: { id: caseId, userId },
          select: { id: true },
        });
        if (!ownedCase) throw new Error("OWNED_CASE_NOT_FOUND");
        return transaction.message.create({
          data: {
            caseId,
            role: MessageRole.USER,
            content: input.content,
            clientRequestId: input.clientRequestId,
          },
        });
      });
      return { message: saved, created: true };
    } catch (error) {
      if (!isUniqueConstraintError(error)) throw error;
      const existing = await this.prisma.message.findFirst({
        where: {
          caseId,
          clientRequestId: input.clientRequestId,
          role: MessageRole.USER,
          case: { userId },
        },
      });
      if (!existing) throw error;
      return { message: existing, created: false };
    }
  }

  async saveAssistantReplyOwned(
    userId: string,
    caseId: string,
    input: {
      inReplyToMessageId: string;
      content: string;
      provider: string;
      model: string;
    },
  ) {
    try {
      return await this.prisma.$transaction(async (transaction) => {
        const userMessage = await transaction.message.findFirst({
          where: {
            id: input.inReplyToMessageId,
            caseId,
            role: MessageRole.USER,
            case: { userId },
          },
        });
        if (!userMessage) throw new Error("OWNED_USER_MESSAGE_NOT_FOUND");
        const existing = await transaction.message.findFirst({
          where: {
            caseId,
            inReplyToMessageId: userMessage.id,
            role: MessageRole.ASSISTANT,
            case: { userId },
          },
        });
        if (existing) return { message: existing, created: false };
        const saved = await transaction.message.create({
          data: {
            caseId,
            role: MessageRole.ASSISTANT,
            content: input.content,
            provider: input.provider,
            model: input.model,
            inReplyToMessageId: userMessage.id,
          },
        });
        return { message: saved, created: true };
      });
    } catch (error) {
      if (!isUniqueConstraintError(error)) throw error;
      const existing = await this.findAssistantReplyOwned(
        userId,
        caseId,
        input.inReplyToMessageId,
      );
      if (!existing) throw error;
      return { message: existing, created: false };
    }
  }

  async findAssistantReplyOwned(
    userId: string,
    caseId: string,
    userMessageId: string,
  ) {
    return this.prisma.message.findFirst({
      where: {
        caseId,
        inReplyToMessageId: userMessageId,
        role: MessageRole.ASSISTANT,
        case: { userId },
      },
    });
  }

  async findRetryableUserMessageOwned(
    userId: string,
    caseId: string,
    userMessageId: string,
  ) {
    return this.prisma.message.findFirst({
      where: {
        id: userMessageId,
        caseId,
        role: MessageRole.USER,
        case: { userId },
        replies: { none: { role: MessageRole.ASSISTANT } },
      },
    });
  }

  async updateProfileAndStatusOwned(
    userId: string,
    caseId: string,
    profile: Parameters<CaseRepository["updateProfileAndStatusOwned"]>[2],
    status: CaseStatusValue,
  ) {
    return this.prisma.$transaction(async (transaction) => {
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
    return this.prisma.conversationSummary.findFirst({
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
      checkpoint = await this.prisma.message.findFirst({
        where: { id: afterMessageId, caseId, case: { userId } },
        select: { createdAt: true, id: true },
      });
    }

    return this.prisma.message.findMany({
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
    return this.prisma.$transaction(async (transaction) => {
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

function isUniqueConstraintError(error: unknown): error is { code: "P2002" } {
  return typeof error === "object" && error !== null && "code" in error && error.code === "P2002";
}
