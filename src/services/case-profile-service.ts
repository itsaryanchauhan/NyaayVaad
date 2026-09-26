import type { StructuredProvider } from "@/ai/interfaces/structured-provider";
import {
  buildCaseProfilePrompt,
  caseProfileSystemPrompt,
} from "@/ai/prompts/case-profile";
import {
  caseProfileExtractionSchema,
  mergeCaseProfile,
} from "@/domain/case-profile";
import { AppError } from "@/domain/errors";
import { profileMaintainedStatus } from "@/domain/research";
import type { CaseRepository } from "@/repositories/contracts";

export class CaseProfileService {
  constructor(
    private readonly cases: CaseRepository,
    private readonly structuredProvider: StructuredProvider,
    private readonly readyThreshold: number,
    private readonly mergeConfidenceFloor: number,
  ) {}

  async updateFromExchange(
    userId: string,
    caseId: string,
    exchange: { user: string; assistant: string },
  ) {
    const ownedCase = await this.cases.findOwnedById(userId, caseId);
    const existing = ownedCase?.profile;
    if (!ownedCase || !existing) throw new AppError("NOT_FOUND", "Case not found.", 404);

    const extraction = await this.structuredProvider.generateStructured({
      system: caseProfileSystemPrompt,
      prompt: buildCaseProfilePrompt(existing, exchange),
      schemaName: "case profile",
      schema: caseProfileExtractionSchema,
    });
    const merged = mergeCaseProfile(
      existing,
      extraction,
      this.mergeConfidenceFloor,
    );
    const status = profileMaintainedStatus(
      ownedCase.status,
      merged.completenessScore >= this.readyThreshold,
    );

    return this.cases.updateProfileAndStatusOwned(userId, caseId, merged, status);
  }
}
