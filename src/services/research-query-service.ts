import type { StructuredProvider } from "@/ai/interfaces/structured-provider";
import {
  buildResearchQueryPrompt,
  researchQuerySystemPrompt,
} from "@/ai/prompts/research-queries";
import type { CaseProfileState } from "@/domain/case-profile";
import { researchPlanSchema } from "@/domain/research";
import { AppError } from "@/domain/errors";

export class ResearchQueryService {
  constructor(private readonly structuredProvider: StructuredProvider) {}

  async generate(
    profile: CaseProfileState,
    conversationSummary: string | null,
  ) {
    const request = {
      system: researchQuerySystemPrompt,
      prompt: buildResearchQueryPrompt(profile, conversationSummary),
      schemaName: "legal research plan",
      schema: researchPlanSchema,
    };
    const caseText = [profile.issue, profile.jurisdiction, profile.facts, profile.desiredOutcome]
      .filter(Boolean).join(" ").toLowerCase();
    let feedback = "";
    for (let attempt = 0; attempt < 2; attempt++) {
      const result = researchPlanSchema.parse(await this.structuredProvider.generateStructured({
        ...request, prompt: request.prompt + feedback,
      }));
      const queryText = [...result.queries.flatMap(q => [q.query, q.purpose]), ...result.keywords].join(" ");
      const references = [
        ...result.statutes,
        ...Array.from(queryText.matchAll(/\b(?:CPC|CrPC|IPC|BNSS|BNS|DRCA)\b/gi), match => match[0]),
        ...Array.from(queryText.matchAll(/\bsections?\s+\d+(?:\([\da-z]+\))*/gi), match => match[0]),
      ];
      const unsupported = [...new Set(references.filter(reference => !caseText.includes(reference.toLowerCase())))];
      if (unsupported.length === 0) return result;
      feedback = `\nValidation feedback: ${JSON.stringify({ unsupportedLegalReferences: unsupported })}. These references are absent from the supplied case profile. Regenerate the plan using generic legal terms instead; do not infer or substitute another code or section.`;
    }
    throw new AppError("PROVIDER_MALFORMED_RESPONSE", "The research plan introduced unsupported legal references. Please retry.", 502, true);
  }
}

