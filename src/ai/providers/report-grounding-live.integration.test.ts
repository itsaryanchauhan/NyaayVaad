import { describe, expect, it } from "vitest";

import { GeminiClaimVerificationProvider } from "./gemini-report-providers";

describe.skipIf(process.env.RUN_REPORT_GROUNDING_INTEGRATION !== "1")("real report grounding", () => {
  it.each([
    { text: "The client owns a small commercial office located in New Delhi, India.", supported: true },
    { text: "The client owns a commercial office located in Mumbai.", supported: false },
  ])("checks profile facts without accepting invented facts: $supported", async ({ text, supported }) => {
    const provider = new GeminiClaimVerificationProvider({
      apiKey: process.env.GEMINI_API_KEY!,
      model: process.env.REPORT_VERIFICATION_MODEL!,
      timeoutMs: 60_000,
    });
    const result = await provider.verify({
      claim: {
        id: "claim-1", basis: "CASE_PROFILE", critical: false,
        text,
        profileFields: ["facts"], evidenceIds: [], quote: null,
      },
      profileSources: [{ field: "facts", value: "I own a small commercial office in New Delhi. I sent a written termination notice in January 2014, which the company acknowledged." }],
      evidence: [],
    });
    expect(result.status === "SUPPORTED").toBe(supported);
    expect(result.supportingEvidenceIds).toEqual([]);
  }, 90_000);
});
