import { expect, it, vi } from "vitest";

vi.mock("pdf-parse", () => {
  throw new Error("PDF native dependency is unavailable");
});

it("keeps non-upload routes available when the PDF runtime cannot load", async () => {
  const { PdfTextExtractor } = await import("./pdf-text-extractor");
  const extractor = new PdfTextExtractor();

  expect(extractor.mediaTypes).toContain("application/pdf");
  await expect(extractor.extract(new Uint8Array())).rejects.toThrow();
});
