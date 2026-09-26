import { describe, expect, it } from "vitest";

import { normalizeLegalText } from "@/legal/documents/normalize-plain-text";

describe("normalizeLegalText", () => {
  it("normalizes line endings and removes whitespace-only paragraphs", () => {
    expect(normalizeLegalText("  Heading  \r\n\r\n \t \r\n\r\n1.  First   paragraph. \r\n").content)
      .toBe("Heading\n\n1. First paragraph.");
  });

  it("preserves meaningful numbered judgment paragraphs", () => {
    expect(normalizeLegalText("1. First finding.\n\n2. Second finding.").content)
      .toBe("1. First finding.\n\n2. Second finding.");
  });

  it("produces a stable hash for equivalent whitespace", () => {
    expect(normalizeLegalText("A  finding\r\n\r\nB finding").contentHash)
      .toBe(normalizeLegalText("A finding\n\nB finding").contentHash);
  });

  it("rejects text without usable content", () => {
    expect(() => normalizeLegalText(" \r\n\t \n")).toThrowError(expect.objectContaining({
      code: "INVALID_INPUT",
    }));
  });
});
