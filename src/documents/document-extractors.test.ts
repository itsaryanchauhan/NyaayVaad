import { readFile } from "node:fs/promises";
import PDFDocument from "pdfkit";
import { describe, expect, it } from "vitest";

import { DocumentExtractionService } from "@/documents/document-extraction-service";
import { DocxTextExtractor } from "@/documents/extractors/docx-text-extractor";
import { PdfTextExtractor } from "@/documents/extractors/pdf-text-extractor";
import { PlainTextExtractor } from "@/documents/extractors/plain-text-extractor";

const service = new DocumentExtractionService(
  [new PdfTextExtractor(), new DocxTextExtractor(), new PlainTextExtractor()],
  { maxBytes: 10 * 1024 * 1024, maxTextChars: 50_000 },
);

async function pdf(text?: string): Promise<Uint8Array> {
  const document = new PDFDocument({ autoFirstPage: true, compress: false });
  const chunks: Buffer[] = [];
  document.on("data", (chunk: Buffer) => chunks.push(chunk));
  const completed = new Promise<Uint8Array>((resolve, reject) => {
    document.on("end", () => resolve(new Uint8Array(Buffer.concat(chunks))));
    document.on("error", reject);
  });
  if (text) document.text(text);
  document.end();
  return completed;
}

describe("real local document extractors", () => {
  it("extracts TXT, generated text PDF, and a synthetic library DOCX without external services", async () => {
    const txt = await service.extract({
      originalName: "notice.txt", mediaType: "text/plain",
      bytes: new TextEncoder().encode("The monthly rent remains fixed for three years."),
    });
    expect(txt.extractedText).toContain("rent remains fixed");

    const parsedPdf = await service.extract({
      originalName: "notice.pdf", mediaType: "application/pdf",
      bytes: await pdf("The monthly rent remains fixed for three years."),
    });
    expect(parsedPdf.extractedText).toContain("rent remains fixed");

    const docxBytes = await readFile(new URL("../../node_modules/mammoth/test/test-data/single-paragraph.docx", import.meta.url));
    const docx = await service.extract({
      originalName: "notice.docx",
      mediaType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      bytes: new Uint8Array(docxBytes),
    });
    expect(docx.extractedText.replace(/\s/g, "").length).toBeGreaterThanOrEqual(20);
  });

  it("rejects an image-only/blank PDF as requiring OCR", async () => {
    await expect(service.extract({
      originalName: "scan.pdf", mediaType: "application/pdf", bytes: await pdf(),
    })).rejects.toMatchObject({ code: "DOCUMENT_OCR_REQUIRED" });
  });
});
