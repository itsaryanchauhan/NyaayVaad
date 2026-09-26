import { z } from "zod";

import type { StructuredProvider } from "@/ai/interfaces/structured-provider";
import {
  buildConversationSummaryPrompt,
  conversationSummarySystemPrompt,
} from "@/ai/prompts/conversation-summary";
import type { CaseRepository } from "@/repositories/contracts";

const summarySchema = z.object({ summary: z.string().trim().min(1).max(12_000) }).strict();

export class ConversationMemoryService {
  constructor(
    private readonly cases: CaseRepository,
    private readonly structuredProvider: StructuredProvider,
    private readonly recentMessageLimit: number,
    private readonly summaryTrigger: number,
  ) {}

  async loadContext(userId: string, caseId: string) {
    const summary = await this.cases.getSummaryOwned(userId, caseId);
    const unsummarized = await this.cases.getMessagesAfterOwned(
      userId,
      caseId,
      summary?.summarizedUntilMessageId ?? null,
    );

    return {
      summary: summary?.summary ?? null,
      recentMessages: unsummarized.slice(-this.recentMessageLimit),
    };
  }

  async maybeSummarize(userId: string, caseId: string) {
    const current = await this.cases.getSummaryOwned(userId, caseId);
    const unsummarized = await this.cases.getMessagesAfterOwned(
      userId,
      caseId,
      current?.summarizedUntilMessageId ?? null,
    );
    if (unsummarized.length <= this.summaryTrigger) return current;

    const batch = unsummarized.slice(0, -this.recentMessageLimit);
    const checkpoint = batch.at(-1);
    if (!checkpoint) return current;

    const result = await this.structuredProvider.generateStructured({
      system: conversationSummarySystemPrompt,
      prompt: buildConversationSummaryPrompt(current?.summary ?? null, batch),
      schemaName: "conversation summary",
      schema: summarySchema,
    });

    return this.cases.upsertSummaryOwned(
      userId,
      caseId,
      result.summary,
      checkpoint.id,
    );
  }
}
