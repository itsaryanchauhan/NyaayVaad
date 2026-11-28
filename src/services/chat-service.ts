import type { ChatProvider } from "@/ai/interfaces/chat-provider";
import { buildIntakeContext, intakeSystemPrompt } from "@/ai/prompts/intake";
import { AppError, toSafeError, type SafeError } from "@/domain/errors";
import { ChatDeliveryError, type SendMessageInput } from "@/domain/messages";
import { hashIntakeProfile, isProfileConfirmed, isReadyForReview } from "@/domain/intake-review";
import { profileMaintainedStatus } from "@/domain/research";
import type {
  CaseDocumentRepository,
  CaseProfileRecord,
  CaseRepository,
  ConversationSummaryRecord,
  MessageRecord,
} from "@/repositories/contracts";

interface ConversationMemoryPort {
  loadContext(
    userId: string,
    caseId: string,
  ): Promise<{ summary: string | null; recentMessages: MessageRecord[] }>;
  maybeSummarize(
    userId: string,
    caseId: string,
  ): Promise<ConversationSummaryRecord | null>;
}

interface CaseProfilePort {
  updateFromUserTurn(
    userId: string,
    caseId: string,
    turn: { user: string; documents: Array<{ name: string; text: string }> },
  ): Promise<CaseProfileRecord>;
}

interface IntakeReviewPort {
  classify(profile: CaseProfileRecord, response: string): Promise<{ decision: "CONFIRM" | "CORRECT" | "UNCLEAR" }>;
}

interface ConfirmationPort {
  confirmExistingUserMessage(
    userId: string,
    caseId: string,
    input: { profileHash: string; messageId: string },
  ): Promise<{ profile: CaseProfileRecord; status: "READY_FOR_RESEARCH" }>;
}

export class ChatService {
  constructor(
    private readonly cases: CaseRepository,
    private readonly chatProvider: ChatProvider,
    private readonly memory: ConversationMemoryPort,
    private readonly profiles: CaseProfilePort,
    private readonly documents?: Pick<CaseDocumentRepository, "loadMessageContextOwned">,
    private readonly review?: IntakeReviewPort,
    private readonly confirmation?: ConfirmationPort,
    private readonly readyThreshold = 0.8,
  ) {}

  async sendMessage(userId: string, caseId: string, input: SendMessageInput) {
    const ownedCase = await this.cases.findOwnedById(userId, caseId);
    if (!ownedCase || !ownedCase.profile) {
      throw new AppError("NOT_FOUND", "Case not found.", 404);
    }
    const caseWithProfile = { ...ownedCase, profile: ownedCase.profile };

    const savedUser = await this.cases.saveUserMessageOwned(userId, caseId, {
      content: input.content,
      clientRequestId: input.clientRequestId,
      attachmentIds: input.attachmentIds ?? [],
    });
    const existingReply = await this.cases.findAssistantReplyOwned(
      userId,
      caseId,
      savedUser.message.id,
    );
    if (existingReply) {
      return this.existingReplyResult(caseWithProfile, savedUser.message, existingReply);
    }
    return this.generateReplyForMessage(userId, caseWithProfile, savedUser.message, true);
  }

  async retryAssistant(userId: string, caseId: string, userMessageId: string) {
    const ownedCase = await this.cases.findOwnedById(userId, caseId);
    if (!ownedCase || !ownedCase.profile) {
      throw new AppError("NOT_FOUND", "Case not found.", 404);
    }
    const caseWithProfile = { ...ownedCase, profile: ownedCase.profile };
    const existingReply = await this.cases.findAssistantReplyOwned(
      userId,
      caseId,
      userMessageId,
    );
    if (existingReply) {
      const userMessage = await this.cases.findRetryableUserMessageOwned(
        userId,
        caseId,
        userMessageId,
      );
      if (!userMessage) throw new AppError("NOT_FOUND", "Message not found.", 404);
      return this.existingReplyResult(caseWithProfile, userMessage, existingReply);
    }
    const userMessage = await this.cases.findRetryableUserMessageOwned(
      userId,
      caseId,
      userMessageId,
    );
    if (!userMessage) {
      throw new AppError("NOT_FOUND", "Message not found.", 404);
    }
    return this.generateReplyForMessage(userId, caseWithProfile, userMessage, false);
  }

  private async generateReplyForMessage(
    userId: string,
    ownedCase: CaseWithProfileWithRequiredProfile,
    userMessage: MessageRecord,
    prepareUserTurn: boolean,
  ) {
    const warnings: string[] = [];
    let profile = ownedCase.profile;
    let status = ownedCase.status;
    if (prepareUserTurn) {
      const attached = this.documents
        ? await this.documents.loadMessageContextOwned(userId, ownedCase.id, userMessage.id)
        : [];
      const documentContext = (attached ?? []).reduce<Array<{ name: string; text: string }>>(
        (items, document) => {
          const used = items.reduce((total, item) => total + item.text.length, 0);
          if (used >= 24_000) return items;
          items.push({
            name: document.originalName,
            text: document.extractedText.slice(0, Math.min(12_000, 24_000 - used)),
          });
          return items;
        },
        [],
      );
      try {
        const awaitingReview = status === "INTAKE" &&
          isReadyForReview(profile, this.readyThreshold) &&
          !isProfileConfirmed(profile);
        const decision = awaitingReview && this.review
          ? await this.review.classify(profile, userMessage.content)
          : null;
        if (decision?.decision === "CONFIRM" && this.confirmation) {
          const confirmed = await this.confirmation.confirmExistingUserMessage(
            userId,
            ownedCase.id,
            { profileHash: hashIntakeProfile(profile), messageId: userMessage.id },
          );
          profile = confirmed.profile;
          status = confirmed.status;
        } else if (decision?.decision !== "UNCLEAR") {
          profile = await this.profiles.updateFromUserTurn(userId, ownedCase.id, {
            user: userMessage.content,
            documents: documentContext,
          });
          status = profileMaintainedStatus(status, isReadyForReview(profile, this.readyThreshold), isProfileConfirmed(profile), hashIntakeProfile(ownedCase.profile) !== hashIntakeProfile(profile));
        }
      } catch {
        warnings.push("CASE_PROFILE_UPDATE_FAILED");
      }
    }

    let savedReply: Awaited<ReturnType<CaseRepository["saveAssistantReplyOwned"]>>;
    try {
      const context = await this.memory.loadContext(userId, ownedCase.id);
      const assistant = await this.chatProvider.generate({
        system: intakeSystemPrompt,
        maxOutputTokens: 600,
        messages: [
          {
            role: "user",
            content: buildIntakeContext(profile, context.summary, status, isReadyForReview(profile, this.readyThreshold)),
          },
          ...context.recentMessages.map((message) => ({
            role: message.role === "USER" ? ("user" as const) : ("assistant" as const),
            content: message.content,
          })),
        ],
      });
      savedReply = await this.cases.saveAssistantReplyOwned(userId, ownedCase.id, {
        inReplyToMessageId: userMessage.id,
        content: assistant.content,
        provider: assistant.provider,
        model: assistant.model,
      });
    } catch (error) {
      throw new ChatDeliveryError(userMessage, safeChatDeliveryError(error));
    }

    if (!savedReply.created) {
      return this.existingReplyResult(ownedCase, userMessage, savedReply.message);
    }

    try {
      await this.memory.maybeSummarize(userId, ownedCase.id);
    } catch {
      warnings.push("CONVERSATION_SUMMARY_UPDATE_FAILED");
    }

    const refreshedCase = await this.cases.findOwnedById(userId, ownedCase.id);
    return {
      userMessage,
      assistantMessage: savedReply.message,
      profile,
      profileHash: hashIntakeProfile(profile),
      status: refreshedCase && refreshedCase.status !== "INTAKE" && refreshedCase.status !== "READY_FOR_RESEARCH"
        ? refreshedCase.status
        : status,
      warnings,
    };
  }

  private existingReplyResult(
    ownedCase: CaseWithProfileWithRequiredProfile,
    userMessage: MessageRecord,
    assistantMessage: MessageRecord,
  ) {
    return {
      userMessage,
      assistantMessage,
      profile: ownedCase.profile,
      profileHash: hashIntakeProfile(ownedCase.profile),
      status: ownedCase.status,
      warnings: [] as string[],
    };
  }
}

type CaseWithProfileWithRequiredProfile = Awaited<
  ReturnType<CaseRepository["findOwnedById"]>
> & { profile: CaseProfileRecord };

function safeChatDeliveryError(error: unknown): SafeError {
  const safe = toSafeError(error);
  if (safe.code.startsWith("PROVIDER_")) return safe;
  return {
    code: "PROVIDER_FAILURE",
    message: "The AI service could not complete this request.",
    status: 502,
    retryable: true,
  };
}
