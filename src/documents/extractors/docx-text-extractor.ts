import mammoth from "mammoth";

import type { DocumentTextExtractor } from "@/documents/interfaces/document-text-extractor";

export class DocxTextExtractor implements DocumentTextExtractor {
  readonly mediaTypes = [
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ] as const;

  async extract(bytes: Uint8Array): Promise<string> {
    return (await mammoth.extractRawText({ buffer: Buffer.from(bytes) })).value;
  }
}
