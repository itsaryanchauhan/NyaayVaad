import { describe, expect, it } from "vitest";

import type { StructuredProvider } from "@/ai/interfaces/structured-provider";
import type { CaseRepository, MessageRecord } from "@/repositories/contracts";
import { ConversationMemoryService } from "@/services/conversation-memory-service";

function message(index: number): MessageRecord {
  return {
    id: `00000000-0000-4000-8000-${String(index).padStart(12, "0")}`,
    caseId: "11111111-1111-4111-8111-111111111111",
    role: index % 2 ? "USER" : "ASSISTANT",
    content: `Message ${index}`,
    provider: null,
    model: null,
    clientRequestId: null,
    inReplyToMessageId: null,
    createdAt: new Date(Date.UTC(2026, 8, 20, 0, index)),
  };
}

function repository(messages: MessageRecord[]) {
  const checkpoints: string[] = [];
  const repo = {
    getSummaryOwned: async () => null,
    getMessagesAfterOwned: async () => messages,
    upsertSummaryOwned: async (
      _userId: string,
      caseId: string,
      summary: string,
      summarizedUntilMessageId: string,
    ) => {
      checkpoints.push(summarizedUntilMessageId);
      return {
        id: "22222222-2222-4222-8222-222222222222",
        caseId,
        summary,
        summarizedUntilMessageId,
        createdAt: new Date(),
        updatedAt: new Date(),
      };
    },
  } as unknown as CaseRepository;
  return { repo, checkpoints };
}

describe("ConversationMemoryService", () => {
  it("keeps only the configured recent window verbatim", async () => {
    const { repo } = repository(Array.from({ length: 8 }, (_, index) => message(index + 1)));
    const provider = { generateStructured: async <T,>() => ({ summary: "summary" }) as T };
    const service = new ConversationMemoryService(repo, provider, 3, 6);

    const context = await service.loadContext("user", "case");

    expect(context.recentMessages.map((item) => item.content)).toEqual([
      "Message 6",
      "Message 7",
      "Message 8",
    ]);
  });

  it("summarizes old messages and checkpoints the last summarized message", async () => {
    const messages = Array.from({ length: 8 }, (_, index) => message(index + 1));
    const { repo, checkpoints } = repository(messages);
    const provider: StructuredProvider = {
      generateStructured: async <T,>() => ({ summary: "Earlier intake details." }) as T,
    };
    const service = new ConversationMemoryService(repo, provider, 3, 6);

    await service.maybeSummarize("user", "case");

    expect(checkpoints).toEqual([messages[4]!.id]);
  });

  it("does not advance a checkpoint when summarization fails", async () => {
    const { repo, checkpoints } = repository(
      Array.from({ length: 8 }, (_, index) => message(index + 1)),
    );
    const provider: StructuredProvider = {
      generateStructured: async () => {
        throw new Error("provider unavailable");
      },
    };
    const service = new ConversationMemoryService(repo, provider, 3, 6);

    await expect(service.maybeSummarize("user", "case")).rejects.toThrow();
    expect(checkpoints).toEqual([]);
  });
});
