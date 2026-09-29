import { describe, expect, it, vi } from "vitest";

import { DocumentExtractionService } from "@/documents/document-extraction-service";
import type { DocumentTextExtractor } from "@/documents/interfaces/document-text-extractor";

const pdf = (text = "Rent is fixed for three years."): DocumentTextExtractor => ({
  mediaTypes: ["application/pdf"],
  extract: vi.fn().mockResolvedValue(text),
});

const input = {
  originalName: "../unsafe/lease.pdf",
  mediaType: "application/pdf",
  bytes: new Uint8Array([1, 2, 3]),
};

describe("DocumentExtractionService", () => {
  it("normalizes extracted text, sanitizes names, and hashes normalized content", async () => {
    const service = new DocumentExtractionService([pdf("Rent is fixed\r\n\r\nfor three years.\f")], {
      maxBytes: 100,
      maxTextChars: 1_000,
    });

    const output = await service.extract(input);

    expect(output.originalName).toBe("lease.pdf");
    expect(output.extractedText).toBe("Rent is fixed\n\nfor three years.");
    expect(output.textHash).toMatch(/^[a-f0-9]{64}$/);
  });

  it.each(["", "   ", "\n\f\n", "too short"])(
    "rejects empty or unusable extraction as OCR-required",
    async (text) => {
      const service = new DocumentExtractionService([pdf(text)], {
        maxBytes: 100,
        maxTextChars: 1_000,
      });
      await expect(service.extract(input)).rejects.toMatchObject({
        code: "DOCUMENT_OCR_REQUIRED",
      });
    },
  );

  it("rejects byte and extracted-text overflow", async () => {
    const byteLimited = new DocumentExtractionService([pdf()], {
      maxBytes: 2,
      maxTextChars: 1_000,
    });
    await expect(byteLimited.extract(input)).rejects.toMatchObject({ code: "DOCUMENT_TOO_LARGE" });

    const textLimited = new DocumentExtractionService([pdf("a".repeat(101))], {
      maxBytes: 100,
      maxTextChars: 100,
    });
    await expect(textLimited.extract(input)).rejects.toMatchObject({ code: "DOCUMENT_TOO_LARGE" });
  });

  it("rejects unsupported and extension/MIME-mismatched files", async () => {
    const service = new DocumentExtractionService([pdf()], { maxBytes: 100, maxTextChars: 1_000 });
    await expect(service.extract({ ...input, originalName: "lease.exe" })).rejects.toMatchObject({
      code: "DOCUMENT_UNSUPPORTED",
    });
    await expect(service.extract({ ...input, originalName: "lease.txt" })).rejects.toMatchObject({
      code: "DOCUMENT_TYPE_MISMATCH",
    });
  });
});
