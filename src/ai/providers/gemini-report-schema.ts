import { z } from "zod";
import { reportResearchPlanSchema } from "@/domain/report-quality-plan";

// Keep the provider schema to Gemini's supported structural subset. Local Zod
// validation applies sizes and numeric bounds after generation.
function structuralSchema(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(structuralSchema);
  if (!value || typeof value !== "object") return value;
  const unsupported = new Set(["$schema", "minItems", "maxItems", "minimum", "maximum", "minLength", "maxLength"]);
  return Object.fromEntries(Object.entries(value).filter(([key]) => !unsupported.has(key)).map(([key, item]) => [key, structuralSchema(item)]));
}
const researchPlan = structuralSchema(z.toJSONSchema(reportResearchPlanSchema, { target: "draft-7" }));

const stringArray = { type: "array", items: { type: "string" } } as const;

const localClaim = {
  type: "object", additionalProperties: false,
  required: ["id", "basis", "text", "critical", "evidenceIds", "profileFields", "quote"],
  properties: {
    id: { type: "string" },
    basis: { type: "string", enum: ["CASE_PROFILE", "LEGAL_AUTHORITY", "SYNTHESIS"] },
    text: { type: "string" }, critical: { type: "boolean" }, evidenceIds: stringArray,
    profileFields: { type: "array", items: { type: "string", enum: ["issue", "jurisdiction", "facts", "desiredOutcome"] } },
    quote: { type: "null" },
  },
} as const;

/** Each section owns its claims. There is no reference-only display shape for
 * the provider to reuse across sections; the adapter creates persisted blocks.
 */
export const geminiStructuredReportJsonSchema = Object.freeze({
  type: "object", additionalProperties: false,
  required: ["title", "sections", "limitations", "researchPlan"],
  properties: {
    title: { type: "string" },
    sections: {
      type: "array", items: {
        type: "object", additionalProperties: false, required: ["key", "heading", "claims"],
        properties: {
          key: { type: "string", enum: ["CASE_OVERVIEW", "FACTS", "LEGAL_ISSUES", "APPLICABLE_LAW", "PRECEDENTS", "ANALYSIS", "NEXT_STEPS", "LIMITATIONS"] },
          heading: { type: "string" },
          claims: { type: "array", items: localClaim },
        },
      },
    },
    limitations: stringArray,
    researchPlan,
  },
} as const);
