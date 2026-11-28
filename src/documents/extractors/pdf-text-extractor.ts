import type { DocumentTextExtractor } from "@/documents/interfaces/document-text-extractor";

export class PdfTextExtractor implements DocumentTextExtractor {
  readonly mediaTypes = ["application/pdf"] as const;

  async extract(bytes: Uint8Array): Promise<string> {
    const { PDFParse } = await import("pdf-parse");
    const parser = new PDFParse({ data: bytes });
    try {
      return (await parser.getText()).text;
    } finally {
      await parser.destroy();
    }
  }
}
