import type { StructuredProvider } from "@/ai/interfaces/structured-provider";
import {
  buildResearchQueryPrompt,
  researchQuerySystemPrompt,
} from "@/ai/prompts/research-queries";
import type { CaseProfileState } from "@/domain/case-profile";
import { researchPlanSchema } from "@/domain/research";

export class ResearchQueryService {
  constructor(private readonly structuredProvider: StructuredProvider) {}

  async generate(
    profile: CaseProfileState,
    conversationSummary: string | null,
  ) {
    const result = await this.structuredProvider.generateStructured({
      system: researchQuerySystemPrompt,
      prompt: buildResearchQueryPrompt(profile, conversationSummary),
      schemaName: "legal research plan",
      schema: researchPlanSchema,
    });
    return researchPlanSchema.parse(result);
  }
}

