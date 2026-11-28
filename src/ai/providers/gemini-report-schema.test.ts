import { describe, expect, it } from "vitest";

import { geminiStructuredReportJsonSchema } from "@/ai/providers/gemini-report-schema";

const forbidden = new Set(["pattern", "minItems", "maxItems", "minimum", "maximum", "minLength", "maxLength"]);

function keys(value: unknown): string[] {
  if (!value || typeof value !== "object") return [];
  return Object.entries(value).flatMap(([key, child]) => [key, ...keys(child)]);
}

describe("Gemini report response schema", () => {
  it("keeps only structural fields and small enums for Gemini compatibility", () => {
    expect(geminiStructuredReportJsonSchema.type).toBe("object");
    expect(geminiStructuredReportJsonSchema.required).toEqual(["title", "sections", "limitations", "researchPlan"]);
    expect(keys(geminiStructuredReportJsonSchema).filter((key) => forbidden.has(key))).toEqual([]);
  });
});
