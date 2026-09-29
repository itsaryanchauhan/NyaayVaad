import { CaseStatus, MessageRole } from "@/generated/prisma/enums";
import type { PrismaClient } from "@/generated/prisma/client";
import { getPrisma } from "@/lib/db/prisma";
import { hashIntakeProfile } from "@/domain/intake-review";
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

  async confirmProfileOwned(
    input: Parameters<CaseRepository["confirmProfileOwned"]>[0],
  ) {
    try {
      return await this.prisma.$transaction(async (transaction) => {
        const ownedCase = await transaction.case.findFirst({
          where: { id: input.caseId, userId: input.userId },
          include: { profile: true },
        });
        if (!ownedCase?.profile) return { outcome: "NOT_FOUND" as const };

        const existingMessage = await transaction.message.findFirst({
          where: {
            caseId: input.caseId,
            ...(input.existingMessageId
              ? { id: input.existingMessageId }
              : { clientRequestId: input.clientRequestId }),
            role: MessageRole.USER,
            case: { userId: input.userId },
          },
        });
        const currentHash = hashIntakeProfile(ownedCase.profile);
        if (
          existingMessage &&
          ownedCase.profile.confirmedHash === currentHash &&
          ownedCase.status === CaseStatus.READY_FOR_RESEARCH
        ) {
          return {
            outcome: "EXISTING" as const,
            profile: ownedCase.profile,
            message: existingMessage,
          };
        }

        if (ownedCase.status !== CaseStatus.INTAKE) {
          return { outcome: "NOT_READY" as const };
        }
        if (ownedCase.profile.completenessScore < input.threshold) {
          return { outcome: "NOT_READY" as const };
        }
        if (currentHash !== input.expectedHash) {
          return { outcome: "STALE" as const };
        }

        const message = existingMessage ?? await transaction.message.create({
          data: {
            caseId: input.caseId,
            role: MessageRole.USER,
            content: "I confirm these case details are accurate.",
            clientRequestId: input.clientRequestId,
          },
        });
        const profile = await transaction.caseProfile.update({
          where: { caseId: input.caseId },
          data: {
            confirmedAt: input.confirmedAt,
            confirmedHash: currentHash,
          },
        });
        const transitioned = await transaction.case.updateMany({
          where: {
            id: input.caseId,
            userId: input.userId,
            status: CaseStatus.INTAKE,
          },
          data: { status: CaseStatus.READY_FOR_RESEARCH },
        });
        if (transitioned.count !== 1) throw new Error("CASE_CONFIRMATION_CONFLICT");

        return { outcome: "CONFIRMED" as const, profile, message };
      });
    } catch (error) {
      if (!isUniqueConstraintError(error)) throw error;
      const existing = await this.prisma.case.findFirst({
        where: { id: input.caseId, userId: input.userId },
        include: {
          profile: true,
          messages: {
            where: {
              ...(input.existingMessageId
                ? { id: input.existingMessageId }
                : { clientRequestId: input.clientRequestId }),
              role: MessageRole.USER,
            },
            take: 1,
          },
        },
      });
      if (
        existing?.profile &&
        existing.messages[0] &&
        existing.status === CaseStatus.READY_FOR_RESEARCH &&
        existing.profile.confirmedHash === hashIntakeProfile(existing.profile)
      ) {
        return {
          outcome: "EXISTING" as const,
          profile: existing.profile,
          message: existing.messages[0],
        };
      }
      throw error;
    }
  }

  async listMessagesOwned(userId: string, caseId: string) {
    const messages = await this.prisma.message.findMany({
      where: { caseId, case: { userId } },
      include: { documents: { include: { document: true }, orderBy: { position: "asc" } } },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    });
    return messages.map(withAttachmentMetadata);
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
    input: { content: string; clientRequestId: string; attachmentIds?: string[] },
  ) {
    try {
      const saved = await this.prisma.$transaction(async (transaction) => {
        const ownedCase = await transaction.case.findFirst({
          where: { id: caseId, userId },
          select: { id: true },
        });
        if (!ownedCase) throw new Error("OWNED_CASE_NOT_FOUND");
        const attachmentIds = input.attachmentIds ?? [];
        const documentIds = [...new Set(attachmentIds)];
        if (documentIds.length !== attachmentIds.length || documentIds.length > 3) {
          throw new Error("INVALID_ATTACHMENTS");
        }
        const documentCount = documentIds.length === 0 ? 0 : await transaction.caseDocument.count({
          where: { id: { in: documentIds }, caseId, case: { userId } },
        });
        if (documentCount !== documentIds.length) throw new Error("OWNED_DOCUMENT_NOT_FOUND");
        return transaction.message.create({
          data: {
            caseId,
            role: MessageRole.USER,
            content: input.content,
            clientRequestId: input.clientRequestId,
            documents: {
              create: documentIds.map((documentId, position) => ({ documentId, position })),
            },
          },
          include: { documents: { include: { document: true }, orderBy: { position: "asc" } } },
        });
      });
      return { message: withAttachmentMetadata(saved), created: true };
    } catch (error) {
      if (!isUniqueConstraintError(error)) throw error;
      const existing = await this.prisma.message.findFirst({
        where: {
          caseId,
          clientRequestId: input.clientRequestId,
          role: MessageRole.USER,
          case: { userId },
        },
        include: { documents: { include: { document: true }, orderBy: { position: "asc" } } },
      });
      if (!existing) throw error;
      return { message: withAttachmentMetadata(existing), created: false };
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

function withAttachmentMetadata<T extends { documents?: Array<{ document: {
  id: string;
  caseId: string;
  originalName: string;
  mediaType: string;
  byteSize: number;
  createdAt: Date;
} }> }>(message: T) {
  const { documents, ...record } = message;
  return {
    ...record,
    attachments: (documents ?? []).map(({ document }) => ({
      id: document.id,
      caseId: document.caseId,
      originalName: document.originalName,
      mediaType: document.mediaType,
      byteSize: document.byteSize,
      createdAt: document.createdAt,
    })),
  };
}
