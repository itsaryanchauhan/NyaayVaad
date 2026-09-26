import { describe, expect, it } from "vitest";

import { chunkLegalDocument } from "@/legal/documents/chunk-document";

const judgment = `A v. B

JUDGMENT

1. The petitioner was dismissed from employment without prior notice.

2. The employer states that the appointment was temporary.

Decision

12. The appeal is allowed and compensation is awarded.`;

describe("chunkLegalDocument", () => {
  it("is deterministic and preserves paragraph traceability", () => {
    const first = chunkLegalDocument(judgment, { maxChars: 120, overlapChars: 35 });
    const second = chunkLegalDocument(judgment, { maxChars: 120, overlapChars: 35 });

    expect(first).toEqual(second);
    expect(first.length).toBeGreaterThan(1);
    expect(first.every((chunk) => chunk.content.length <= 120)).toBe(true);
    expect(first.every((chunk, index) => chunk.chunkIndex === index)).toBe(true);
    expect(first.every((chunk) => chunk.charEnd > chunk.charStart)).toBe(true);
    expect(first.some((chunk) => chunk.heading === "Decision")).toBe(true);
  });

  it("uses complete trailing paragraphs for overlap", () => {
    const chunks = chunkLegalDocument(judgment, { maxChars: 120, overlapChars: 70 });
    expect(chunks[1]?.content).toContain("2. The employer states");
  });

  it("splits a single oversized paragraph by sentences and words", () => {
    const content = `Reasons\n\n${"A long legal sentence with material facts. ".repeat(12)}`;
    const chunks = chunkLegalDocument(content, { maxChars: 100, overlapChars: 15 });

    expect(chunks.length).toBeGreaterThan(3);
    expect(chunks.every((chunk) => chunk.content.length <= 100)).toBe(true);
    expect(chunks.map((chunk) => chunk.content).join(" ")).toContain("material facts");
  });

  it("rejects empty normalized content and invalid bounds", () => {
    expect(() => chunkLegalDocument("   ", { maxChars: 100, overlapChars: 10 }))
      .toThrow();
    expect(() => chunkLegalDocument("Text", { maxChars: 100, overlapChars: 100 }))
      .toThrow();
  });
});

