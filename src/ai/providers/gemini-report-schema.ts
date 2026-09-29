const stringArray = { type: "array", items: { type: "string" } } as const;

export const geminiStructuredReportJsonSchema = Object.freeze({
  type: "object",
  additionalProperties: false,
  required: ["title", "claims", "sections", "limitations"],
  properties: {
    title: { type: "string" },
    claims: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["id", "basis", "text", "critical", "evidenceIds", "profileFields", "quote"],
        properties: {
          id: { type: "string" },
          basis: { type: "string", enum: ["CASE_PROFILE", "LEGAL_AUTHORITY", "SYNTHESIS"] },
          text: { type: "string" },
          critical: { type: "boolean" },
          evidenceIds: stringArray,
          profileFields: { type: "array", items: { type: "string", enum: ["issue", "jurisdiction", "facts", "desiredOutcome"] } },
          quote: {
            anyOf: [
              { type: "null" },
              {
                type: "object", additionalProperties: false, required: ["text", "evidenceId"],
                properties: { text: { type: "string" }, evidenceId: { type: "string" } },
              },
            ],
          },
        },
      },
    },
    sections: {
      type: "array",
      items: {
        type: "object", additionalProperties: false, required: ["key", "heading", "blocks"],
        properties: {
          key: { type: "string", enum: ["CASE_OVERVIEW", "FACTS", "LEGAL_ISSUES", "APPLICABLE_LAW", "PRECEDENTS", "ANALYSIS", "NEXT_STEPS", "LIMITATIONS"] },
          heading: { type: "string" },
          blocks: {
            type: "array",
            items: {
              type: "object", additionalProperties: false, required: ["kind", "text", "claimIds"],
              properties: {
                kind: { type: "string", enum: ["PARAGRAPH", "BULLET"] },
                text: { type: "string" },
                claimIds: stringArray,
              },
            },
          },
        },
      },
    },
    limitations: stringArray,
  },
} as const);
