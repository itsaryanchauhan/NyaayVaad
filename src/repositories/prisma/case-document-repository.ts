import { MessageRole } from "@/generated/prisma/enums";
import type { PrismaClient } from "@/generated/prisma/client";
import { getPrisma } from "@/lib/db/prisma";
import type { CaseDocumentRepository } from "@/repositories/contracts";

export class PrismaCaseDocumentRepository implements CaseDocumentRepository {
  constructor(private readonly prisma: PrismaClient = getPrisma()) {}

  async saveOwned(
    userId: string,
    caseId: string,
    document: Parameters<CaseDocumentRepository["saveOwned"]>[2],
  ) {
    return this.prisma.$transaction(async (transaction) => {
      const owned = await transaction.case.findFirst({ where: { id: caseId, userId }, select: { id: true } });
      if (!owned) return null;
      return transaction.caseDocument.upsert({
        where: { caseId_textHash: { caseId, textHash: document.textHash } },
        create: { caseId, ...document },
        update: {
          originalName: document.originalName,
          mediaType: document.mediaType,
          byteSize: document.byteSize,
        },
      });
    });
  }

  async listOwned(userId: string, caseId: string) {
    const owned = await this.prisma.case.findFirst({ where: { id: caseId, userId }, select: { id: true } });
    if (!owned) return null;
    return this.prisma.caseDocument.findMany({ where: { caseId }, orderBy: [{ createdAt: "asc" }, { id: "asc" }] });
  }

  async linkToUserMessageOwned(input: Parameters<CaseDocumentRepository["linkToUserMessageOwned"]>[0]) {
    return this.prisma.$transaction(async (transaction) => {
      const message = await transaction.message.findFirst({
        where: { id: input.messageId, caseId: input.caseId, role: MessageRole.USER, case: { userId: input.userId } },
        select: { id: true },
      });
      if (!message) return false;
      const uniqueIds = [...new Set(input.documentIds)];
      if (uniqueIds.length !== input.documentIds.length || uniqueIds.length > 3) return false;
      const count = await transaction.caseDocument.count({
        where: { id: { in: uniqueIds }, caseId: input.caseId, case: { userId: input.userId } },
      });
      if (count !== uniqueIds.length) return false;
      for (const [position, documentId] of uniqueIds.entries()) {
        await transaction.messageCaseDocument.upsert({
          where: { messageId_documentId: { messageId: input.messageId, documentId } },
          create: { messageId: input.messageId, documentId, position },
          update: { position },
        });
      }
      return true;
    });
  }

  async loadMessageContextOwned(userId: string, caseId: string, messageId: string) {
    const message = await this.prisma.message.findFirst({
      where: { id: messageId, caseId, role: MessageRole.USER, case: { userId } },
      select: { id: true },
    });
    if (!message) return null;
    const links = await this.prisma.messageCaseDocument.findMany({
      where: { messageId, document: { caseId, case: { userId } } },
      include: { document: true },
      orderBy: { position: "asc" },
      take: 3,
    });
    return links.map((link) => link.document);
  }
}
