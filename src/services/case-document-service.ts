import { AppError } from "@/domain/errors";
import type { DocumentExtractionService } from "@/documents/document-extraction-service";
import type { CaseDocumentRepository } from "@/repositories/contracts";

export class CaseDocumentService {
  constructor(
    private readonly documents: Pick<CaseDocumentRepository, "saveOwned" | "listOwned">,
    private readonly extraction: Pick<DocumentExtractionService, "extract">,
  ) {}

  async uploadOwned(userId: string, caseId: string, file: { name: string; type: string; bytes: Uint8Array }) {
    const extracted = await this.extraction.extract({
      originalName: file.name,
      mediaType: file.type,
      bytes: file.bytes,
    });
    const saved = await this.documents.saveOwned(userId, caseId, extracted);
    if (!saved) throw new AppError("NOT_FOUND", "Case not found.", 404);
    return this.toSafeMetadata(saved);
  }

  async listOwned(userId: string, caseId: string) {
    const documents = await this.documents.listOwned(userId, caseId);
    if (!documents) throw new AppError("NOT_FOUND", "Case not found.", 404);
    return documents.map((document) => this.toSafeMetadata(document));
  }

  private toSafeMetadata(document: Awaited<ReturnType<CaseDocumentRepository["saveOwned"]>> & {}) {
    if (!document) throw new AppError("NOT_FOUND", "Document not found.", 404);
    return {
      id: document.id,
      caseId: document.caseId,
      originalName: document.originalName,
      mediaType: document.mediaType,
      byteSize: document.byteSize,
      createdAt: document.createdAt,
    };
  }
}
