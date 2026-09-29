import { z } from "zod";

import type { StructuredProvider } from "@/ai/interfaces/structured-provider";
import { buildIntakeReviewPrompt, intakeReviewSystemPrompt } from "@/ai/prompts/intake-review";
import type { CaseProfileRecord } from "@/repositories/contracts";

export const intakeReviewDecisionSchema = z.object({
  decision: z.enum(["CONFIRM", "CORRECT", "UNCLEAR"]),
}).strict();

export class IntakeReviewService {
  constructor(private readonly provider: StructuredProvider) {}

  classify(profile: CaseProfileRecord, response: string) {
    return this.provider.generateStructured({
      system: intakeReviewSystemPrompt,
      prompt: buildIntakeReviewPrompt(profile, response),
      schemaName: "intake review decision",
      schema: intakeReviewDecisionSchema,
    });
  }
}
