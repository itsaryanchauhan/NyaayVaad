import { AppError } from "@/domain/errors";
import type { ConfirmCaseProfileInput } from "@/domain/intake-review";
import type { CaseRepository } from "@/repositories/contracts";

export class CaseConfirmationService {
  constructor(
    private readonly cases: Pick<CaseRepository, "confirmProfileOwned">,
    private readonly readinessThreshold: number,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async confirm(userId: string, caseId: string, input: ConfirmCaseProfileInput) {
    return this.confirmWithMessage(userId, caseId, {
      expectedHash: input.profileHash,
      clientRequestId: input.clientRequestId,
    });
  }

  async confirmExistingUserMessage(
    userId: string,
    caseId: string,
    input: { profileHash: string; messageId: string },
  ) {
    return this.confirmWithMessage(userId, caseId, {
      expectedHash: input.profileHash,
      existingMessageId: input.messageId,
    });
  }

  private async confirmWithMessage(
    userId: string,
    caseId: string,
    message: { expectedHash: string; clientRequestId?: string; existingMessageId?: string },
  ) {
    const result = await this.cases.confirmProfileOwned({
      userId,
      caseId,
      expectedHash: message.expectedHash,
      threshold: this.readinessThreshold,
      clientRequestId: message.clientRequestId,
      existingMessageId: message.existingMessageId,
      confirmedAt: this.now(),
    });

    switch (result.outcome) {
      case "NOT_FOUND":
        throw new AppError("NOT_FOUND", "Case not found.", 404);
      case "NOT_READY":
        throw new AppError(
          "CASE_NOT_READY",
          "The case details need more information before they can be confirmed.",
          409,
        );
      case "STALE":
        throw new AppError(
          "PROFILE_REVIEW_STALE",
          "The case details changed. Please review the latest version before confirming.",
          409,
        );
      case "CONFIRMED":
      case "EXISTING":
        return {
          profile: result.profile,
          message: result.message,
          status: "READY_FOR_RESEARCH" as const,
          existing: result.outcome === "EXISTING",
        };
    }
  }
}
