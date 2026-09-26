import type { ChatProvider } from "@/ai/interfaces/chat-provider";
import { buildIntakeContext, intakeSystemPrompt } from "@/ai/prompts/intake";
import { AppError } from "@/domain/errors";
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

  async sendMessage(userId: string, caseId: string, content: string) {
    const ownedCase = await this.cases.findOwnedById(userId, caseId);
    if (!ownedCase || !ownedCase.profile) {
      throw new AppError("NOT_FOUND", "Case not found.", 404);
    }

    await this.cases.saveMessageOwned(userId, caseId, {
      role: "USER",
      content,
    });
    const context = await this.memory.loadContext(userId, caseId);
    const assistant = await this.chatProvider.generate({
      system: intakeSystemPrompt,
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
    const savedAssistant = await this.cases.saveMessageOwned(userId, caseId, {
      role: "ASSISTANT",
      content: assistant.content,
      provider: assistant.provider,
      model: assistant.model,
    });

    const warnings: string[] = [];
    let profile = ownedCase.profile;
    try {
      profile = await this.profiles.updateFromExchange(userId, caseId, {
        user: content,
        assistant: assistant.content,
      });
    } catch {
      warnings.push("CASE_PROFILE_UPDATE_FAILED");
    }

    try {
      await this.memory.maybeSummarize(userId, caseId);
    } catch {
      warnings.push("CONVERSATION_SUMMARY_UPDATE_FAILED");
    }

    const refreshedCase = await this.cases.findOwnedById(userId, caseId);
    return {
      message: savedAssistant,
      profile,
      status: refreshedCase?.status ?? ownedCase.status,
      warnings,
    };
  }
}
