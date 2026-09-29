import type { ChatProvider } from "@/ai/interfaces/chat-provider";
import { buildIntakeContext, intakeSystemPrompt } from "@/ai/prompts/intake";
import { AppError, toSafeError, type SafeError } from "@/domain/errors";
import { ChatDeliveryError, type SendMessageInput } from "@/domain/messages";
import type {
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
  updateFromExchange(
    userId: string,
    caseId: string,
    exchange: { user: string; assistant: string },
  ): Promise<CaseProfileRecord>;
}

export class ChatService {
  constructor(
    private readonly cases: CaseRepository,
    private readonly chatProvider: ChatProvider,
    private readonly memory: ConversationMemoryPort,
    private readonly profiles: CaseProfilePort,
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
    return this.generateReplyForMessage(userId, caseWithProfile, savedUser.message);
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
    return this.generateReplyForMessage(userId, caseWithProfile, userMessage);
  }

  private async generateReplyForMessage(
    userId: string,
    ownedCase: CaseWithProfileWithRequiredProfile,
    userMessage: MessageRecord,
  ) {
    let savedReply: Awaited<ReturnType<CaseRepository["saveAssistantReplyOwned"]>>;
    try {
      const context = await this.memory.loadContext(userId, ownedCase.id);
      const assistant = await this.chatProvider.generate({
        system: intakeSystemPrompt,
        maxOutputTokens: 300,
        messages: [
          {
            role: "user",
            content: buildIntakeContext(ownedCase.profile, context.summary),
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

    const warnings: string[] = [];
    let profile = ownedCase.profile;
    try {
      profile = await this.profiles.updateFromExchange(userId, ownedCase.id, {
        user: userMessage.content,
        assistant: savedReply.message.content,
      });
    } catch {
      warnings.push("CASE_PROFILE_UPDATE_FAILED");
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
      status: refreshedCase?.status ?? ownedCase.status,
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
