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
import { hashIntakeProfile, isProfileConfirmed } from "@/domain/intake-review";
import type { CaseRepository } from "@/repositories/contracts";

export class CaseProfileService {
  constructor(
    private readonly cases: CaseRepository,
    private readonly structuredProvider: StructuredProvider,
    private readonly readyThreshold: number,
    private readonly mergeConfidenceFloor: number,
  ) {}

  async updateFromUserTurn(
    userId: string,
    caseId: string,
    turn: { user: string; documents: Array<{ name: string; text: string }> },
  ) {
    const ownedCase = await this.cases.findOwnedById(userId, caseId);
    const existing = ownedCase?.profile;
    if (!ownedCase || !existing) throw new AppError("NOT_FOUND", "Case not found.", 404);

    const extraction = await this.structuredProvider.generateStructured({
      system: caseProfileSystemPrompt,
      prompt: buildCaseProfilePrompt(existing, turn),
      schemaName: "case profile",
      schema: caseProfileExtractionSchema,
    });
    const merged = mergeCaseProfile(
      existing,
      extraction,
      this.mergeConfidenceFloor,
    );
    const confirmableChanged = hashIntakeProfile(existing) !== hashIntakeProfile(merged);
    const confirmed = !confirmableChanged && isProfileConfirmed(existing);
    const status = profileMaintainedStatus(
      ownedCase.status,
      merged.completenessScore >= this.readyThreshold,
      confirmed,
    );
    return this.cases.updateProfileAndStatusOwned(
      userId,
      caseId,
      {
        ...merged,
        ...(confirmableChanged ? { confirmedAt: null, confirmedHash: null } : {}),
      },
      status,
    );
  }

  updateFromExchange(userId: string, caseId: string, exchange: { user: string; assistant: string }) {
    return this.updateFromUserTurn(userId, caseId, { user: exchange.user, documents: [] });
  }
}
