import { describe, expect, it } from "vitest";

import type { ChatProvider } from "@/ai/interfaces/chat-provider";
import type {
  CaseProfileRecord,
  CaseRepository,
  CaseWithProfile,
  MessageRecord,
} from "@/repositories/contracts";
import { ChatService } from "@/services/chat-service";

const caseId = "11111111-1111-4111-8111-111111111111";
const userId = "22222222-2222-4222-8222-222222222222";
const emptyProfile: CaseProfileRecord = {
  id: "33333333-3333-4333-8333-333333333333",
  caseId,
  issue: null,
  issueConfidence: 0,
  jurisdiction: null,
  jurisdictionConfidence: 0,
  facts: null,
  factsConfidence: 0,
  desiredOutcome: null,
  desiredOutcomeConfidence: 0,
  completenessScore: 0,
  createdAt: new Date(),
  updatedAt: new Date(),
};
const ownedCase: CaseWithProfile = {
  id: caseId,
  userId,
  title: "Workplace issue",
  status: "INTAKE",
  createdAt: new Date(),
  updatedAt: new Date(),
  profile: emptyProfile,
};

function harness(chatProvider: ChatProvider) {
  const saved: MessageRecord[] = [];
  const repository = {
    findOwnedById: async (seenUserId: string, seenCaseId: string) =>
      seenUserId === userId && seenCaseId === caseId ? ownedCase : null,
    saveMessageOwned: async (
      _userId: string,
      savedCaseId: string,
      input: { role: "USER" | "ASSISTANT"; content: string; provider?: string; model?: string },
    ) => {
      const record: MessageRecord = {
        id: `44444444-4444-4444-8444-${String(saved.length).padStart(12, "0")}`,
        caseId: savedCaseId,
        role: input.role,
        content: input.content,
        provider: input.provider ?? null,
        model: input.model ?? null,
        clientRequestId: null,
        inReplyToMessageId: null,
        createdAt: new Date(),
      };
      saved.push(record);
      return record;
    },
  } as unknown as CaseRepository;
  const memory = {
    loadContext: async () => ({ summary: null, recentMessages: saved }),
    maybeSummarize: async () => null,
  };
  const profiles = {
    updateFromExchange: async () => emptyProfile,
  };
  return {
    saved,
    service: new ChatService(repository, chatProvider, memory, profiles),
  };
}

describe("ChatService", () => {
  it("persists the user and assistant messages in order", async () => {
    const { service, saved } = harness({
      generate: async () => ({
        content: "Which city did this happen in?",
        provider: "groq",
        model: "chat-model",
      }),
    });

    const result = await service.sendMessage(userId, caseId, "My employer dismissed me.");

    expect(saved.map(({ role, content }) => ({ role, content }))).toEqual([
      { role: "USER", content: "My employer dismissed me." },
      { role: "ASSISTANT", content: "Which city did this happen in?" },
    ]);
    expect(result.message.provider).toBe("groq");
  });

  it("keeps the persisted user message when chat generation fails", async () => {
    const { service, saved } = harness({
      generate: async () => {
        throw new Error("provider unavailable");
      },
    });

    await expect(
      service.sendMessage(userId, caseId, "My employer dismissed me."),
    ).rejects.toThrow("provider unavailable");
    expect(saved.map((item) => item.role)).toEqual(["USER"]);
  });

  it("returns the assistant reply with a warning when profile extraction fails", async () => {
    const { saved } = harness({
      generate: async () => ({ content: "Tell me more.", provider: "groq", model: "model" }),
    });
    const repository = {
      findOwnedById: async () => ownedCase,
      saveMessageOwned: async (
        _userId: string,
        _caseId: string,
        input: { role: "USER" | "ASSISTANT"; content: string },
      ) => {
        const record = {
          id: crypto.randomUUID(), caseId, provider: null, model: null, createdAt: new Date(), ...input,
        } as MessageRecord;
        saved.push(record);
        return record;
      },
    } as unknown as CaseRepository;
    const service = new ChatService(
      repository,
      { generate: async () => ({ content: "Tell me more.", provider: "groq", model: "model" }) },
      { loadContext: async () => ({ summary: null, recentMessages: saved }), maybeSummarize: async () => null },
      { updateFromExchange: async () => { throw new Error("bad structured output"); } },
    );

    const result = await service.sendMessage(userId, caseId, "There was no notice.");

    expect(result.message.content).toBe("Tell me more.");
    expect(result.warnings).toContain("CASE_PROFILE_UPDATE_FAILED");
    expect(result.profile).toEqual(emptyProfile);
  });

  it("rejects a cross-user case lookup before writing a message", async () => {
    const { service, saved } = harness({
      generate: async () => ({ content: "unused", provider: "groq", model: "model" }),
    });

    await expect(
      service.sendMessage("55555555-5555-4555-8555-555555555555", caseId, "private"),
    ).rejects.toMatchObject({ code: "NOT_FOUND", status: 404 });
    expect(saved).toEqual([]);
  });
});
