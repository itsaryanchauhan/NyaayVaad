import type { DocumentTextExtractor } from "@/documents/interfaces/document-text-extractor";

export class PlainTextExtractor implements DocumentTextExtractor {
  readonly mediaTypes = ["text/plain"] as const;

  async extract(bytes: Uint8Array): Promise<string> {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  }
}
