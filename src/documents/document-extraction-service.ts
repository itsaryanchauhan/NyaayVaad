import { createHash } from "node:crypto";
import { basename, extname } from "node:path";

import { AppError, type AppErrorCode } from "@/domain/errors";
import type {
  DocumentTextExtractor,
  ExtractedCaseDocument,
} from "@/documents/interfaces/document-text-extractor";

const mediaByExtension: Record<string, string> = {
  ".pdf": "application/pdf",
  ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".txt": "text/plain",
};

export class DocumentExtractionService {
  constructor(
    private readonly extractors: readonly DocumentTextExtractor[],
    private readonly limits: { maxBytes: number; maxTextChars: number },
  ) {}

  async extract(input: {
    originalName: string;
    mediaType: string;
    bytes: Uint8Array;
  }): Promise<ExtractedCaseDocument> {
    const originalName = basename(input.originalName.replaceAll("\\", "/")).slice(0, 255);
    const expectedMediaType = mediaByExtension[extname(originalName).toLowerCase()];
    if (!expectedMediaType) throw this.error("DOCUMENT_UNSUPPORTED", "Only PDF, DOCX, and TXT files are supported.");
    if (expectedMediaType !== input.mediaType) {
      throw this.error("DOCUMENT_TYPE_MISMATCH", "The filename and file type do not match.");
    }
    if (input.bytes.byteLength > this.limits.maxBytes) {
      throw this.error("DOCUMENT_TOO_LARGE", "The document exceeds the upload size limit.");
    }
    const extractor = this.extractors.find((candidate) => candidate.mediaTypes.includes(input.mediaType));
    if (!extractor) throw this.error("DOCUMENT_UNSUPPORTED", "This document type is not supported.");

    let raw: string;
    try {
      raw = await extractor.extract(input.bytes);
    } catch (cause) {
      const message = cause instanceof Error ? cause.message.toLowerCase() : "";
      if (message.includes("password") || message.includes("encrypted")) {
        throw this.error("DOCUMENT_ENCRYPTED", "Password-protected documents are not supported.", cause);
      }
      throw this.error("DOCUMENT_MALFORMED", "The document could not be read.", cause);
    }
    const extractedText = normalizeDocumentText(raw);
    if (extractedText.replace(/\s/g, "").length < 20) {
      throw this.error("DOCUMENT_OCR_REQUIRED", "No usable text was found. Scanned documents need OCR, which is not supported yet.");
    }
    if (extractedText.length > this.limits.maxTextChars) {
      throw this.error("DOCUMENT_TOO_LARGE", "The extracted document text exceeds the supported limit.");
    }
    return {
      originalName,
      mediaType: input.mediaType,
      byteSize: input.bytes.byteLength,
      textHash: createHash("sha256").update(extractedText).digest("hex"),
      extractedText,
    };
  }

  private error(code: AppErrorCode, message: string, cause?: unknown) {
    return new AppError(code, message, code === "DOCUMENT_TOO_LARGE" ? 413 : 400, false, { cause });
  }
}

export function normalizeDocumentText(value: string): string {
  return value
    .replace(/\r\n?/g, "\n")
    .replace(/\f/g, "\n")
    .split("\n")
    .map((line) => line.replace(/[\t ]+/g, " ").trim())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
