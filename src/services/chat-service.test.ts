import { describe, expect, it, vi } from "vitest";

import type { ChatProvider } from "@/ai/interfaces/chat-provider";
import { AppError } from "@/domain/errors";
import { ChatDeliveryError } from "@/domain/messages";
import type {
  CaseProfileRecord,
  CaseRepository,
  CaseWithProfile,
  MessageRecord,
} from "@/repositories/contracts";
import { ChatService } from "@/services/chat-service";

const caseId = "11111111-1111-4111-8111-111111111111";
const userId = "22222222-2222-4222-8222-222222222222";
const requestId = "55555555-5555-4555-8555-555555555555";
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
  confirmedAt: null,
  confirmedHash: null,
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

function harness(options: {
  generate?: ChatProvider["generate"];
  profileFails?: boolean;
  summaryFails?: boolean;
  initialProfile?: CaseProfileRecord;
  initialStatus?: CaseWithProfile["status"];
  updatedProfile?: CaseProfileRecord;
  reviewDecision?: "CONFIRM" | "CORRECT" | "UNCLEAR";
} = {}) {
  const messages: MessageRecord[] = [];
  const generate = vi.fn(options.generate ?? (async () => ({
    content: "Which city did this happen in?",
    provider: "groq",
    model: "chat-model",
  })));
  const repository = {
    findOwnedById: async (seenUserId: string, seenCaseId: string) =>
      seenUserId === userId && seenCaseId === caseId
        ? { ...ownedCase, status: options.initialStatus ?? ownedCase.status, profile: options.initialProfile ?? emptyProfile }
        : null,
    saveUserMessageOwned: async (
      seenUserId: string,
      seenCaseId: string,
      input: { content: string; clientRequestId: string },
    ) => {
      if (seenUserId !== userId || seenCaseId !== caseId) throw new Error("OWNED_CASE_NOT_FOUND");
      const existing = messages.find((item) => item.clientRequestId === input.clientRequestId);
      if (existing) return { message: existing, created: false };
      const record: MessageRecord = {
        id: `44444444-4444-4444-8444-${String(messages.length).padStart(12, "0")}`,
        caseId,
        role: "USER",
        content: input.content,
        provider: null,
        model: null,
        clientRequestId: input.clientRequestId,
        inReplyToMessageId: null,
        createdAt: new Date(),
      };
      messages.push(record);
      return { message: record, created: true };
    },
    saveAssistantReplyOwned: async (
      seenUserId: string,
      seenCaseId: string,
      input: {
        inReplyToMessageId: string;
        content: string;
        provider: string;
        model: string;
      },
    ) => {
      const userMessage = messages.find((item) =>
        item.id === input.inReplyToMessageId &&
        item.role === "USER" &&
        seenUserId === userId &&
        seenCaseId === caseId);
      if (!userMessage) throw new Error("OWNED_USER_MESSAGE_NOT_FOUND");
      const existing = messages.find((item) => item.inReplyToMessageId === userMessage.id);
      if (existing) return { message: existing, created: false };
      const record: MessageRecord = {
        id: `44444444-4444-4444-8444-${String(messages.length).padStart(12, "0")}`,
        caseId,
        role: "ASSISTANT",
        content: input.content,
        provider: input.provider,
        model: input.model,
        clientRequestId: null,
        inReplyToMessageId: userMessage.id,
        createdAt: new Date(),
      };
      messages.push(record);
      return { message: record, created: true };
    },
    findAssistantReplyOwned: async (
      seenUserId: string,
      seenCaseId: string,
      userMessageId: string,
    ) => messages.find((item) =>
      seenUserId === userId &&
      seenCaseId === caseId &&
      item.role === "ASSISTANT" &&
      item.inReplyToMessageId === userMessageId) ?? null,
    findRetryableUserMessageOwned: async (
      seenUserId: string,
      seenCaseId: string,
      userMessageId: string,
    ) => messages.find((item) =>
      seenUserId === userId &&
      seenCaseId === caseId &&
      item.role === "USER" &&
      item.id === userMessageId) ?? null,
  } as unknown as CaseRepository;
  const memory = {
    loadContext: vi.fn(async () => ({ summary: null, recentMessages: [...messages] })),
    maybeSummarize: vi.fn(async () => {
      if (options.summaryFails) throw new Error("summary failed");
      return null;
    }),
  };
  const profiles = {
    updateFromUserTurn: vi.fn(async () => {
      if (options.profileFails) throw new Error("profile failed");
      return options.updatedProfile ?? emptyProfile;
    }),
  };
  const review = options.reviewDecision
    ? { classify: vi.fn(async () => ({ decision: options.reviewDecision! })) }
    : undefined;
  const confirmation = options.reviewDecision
    ? {
        confirmExistingUserMessage: vi.fn(async () => ({
          profile: {
            ...(options.initialProfile ?? emptyProfile),
            confirmedAt: new Date(),
            confirmedHash: "confirmed",
          },
          status: "READY_FOR_RESEARCH" as const,
        })),
      }
    : undefined;
  return {
    messages,
    generate,
    review,
    confirmation,
    service: new ChatService(repository, { generate }, memory, profiles, undefined, review, confirmation),
  };
}

describe("ChatService", () => {
  it("removes stale ready status from the AI context after intake is reassessed", async () => {
    const fixture = harness({
      initialStatus: "READY_FOR_RESEARCH",
      initialProfile: { ...emptyProfile, completenessScore: .9 },
      updatedProfile: { ...emptyProfile, completenessScore: .3 },
    });
    const result = await fixture.service.sendMessage(userId, caseId, { content: "Actually I do not know those details.", clientRequestId: requestId });
    const context = fixture.generate.mock.calls[0]?.[0]?.messages[0]?.content;
    expect(context).toContain("Workflow state (application-controlled data):\nINTAKE");
    expect(context).not.toContain("READY_FOR_RESEARCH");
    expect(result.status).toBe("INTAKE");
  });
  it("confirms a reviewed complete profile through the persisted typed reply", async () => {
    const completeProfile: CaseProfileRecord = {
      ...emptyProfile,
      issue: "Rent dispute", issueConfidence: 0.95,
      jurisdiction: "Delhi", jurisdictionConfidence: 0.95,
      facts: "Written three-year fixed-rent agreement.", factsConfidence: 0.9,
      desiredOutcome: "Compensation", desiredOutcomeConfidence: 0.9,
      completenessScore: 0.92,
    };
    const fixture = harness({ initialProfile: completeProfile, reviewDecision: "CONFIRM" });

    const result = await fixture.service.sendMessage(userId, caseId, {
      content: "Yes, those details are correct.", clientRequestId: requestId,
    });

    expect(fixture.confirmation?.confirmExistingUserMessage).toHaveBeenCalledWith(
      userId, caseId, expect.objectContaining({ messageId: result.userMessage.id }),
    );
    expect(result.status).toBe("READY_FOR_RESEARCH");
    expect(fixture.messages.filter(({ role }) => role === "USER")).toHaveLength(1);
    expect(fixture.generate).toHaveBeenCalledWith(expect.objectContaining({
      messages: expect.arrayContaining([
        expect.objectContaining({ content: expect.stringContaining("READY_FOR_RESEARCH") }),
      ]),
    }));
  });

  it("returns the authoritative persisted user and assistant messages", async () => {
    const fixture = harness();
    const result = await fixture.service.sendMessage(userId, caseId, {
      content: "My employer dismissed me.",
      clientRequestId: requestId,
    });

    expect(result.userMessage).toEqual(fixture.messages[0]);
    expect(result.assistantMessage).toEqual(fixture.messages[1]);
    expect(result.assistantMessage.inReplyToMessageId).toBe(result.userMessage.id);
    expect(fixture.messages.map(({ role }) => role)).toEqual(["USER", "ASSISTANT"]);
    expect(fixture.generate).toHaveBeenCalledWith(expect.objectContaining({
      maxOutputTokens: 600,
      system: expect.stringContaining("two to four short sentences"),
    }));
    expect(fixture.generate).toHaveBeenCalledWith(expect.objectContaining({
      system: expect.stringContaining("ask the user to confirm or correct"),
    }));
  });

  it("throws a safe typed delivery error while retaining the persisted user message", async () => {
    const fixture = harness({
      generate: async () => {
        throw new AppError("PROVIDER_RATE_LIMITED", "The AI service is busy. Please retry shortly.", 429, true);
      },
    });
    const failure = await fixture.service.sendMessage(userId, caseId, {
      content: "My employer dismissed me.",
      clientRequestId: requestId,
    }).catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(ChatDeliveryError);
    expect(failure).toMatchObject({
      code: "PROVIDER_RATE_LIMITED",
      status: 429,
      retryable: true,
      message: "The AI service is busy. Please retry shortly.",
      persistedUserMessage: fixture.messages[0],
    });
    expect(failure).not.toHaveProperty("cause");
    expect(fixture.messages.map(({ role }) => role)).toEqual(["USER"]);
  });

  it("reuses an existing reply for the same client request without another provider call", async () => {
    const fixture = harness();
    const input = { content: "My employer dismissed me.", clientRequestId: requestId };

    const first = await fixture.service.sendMessage(userId, caseId, input);
    const second = await fixture.service.sendMessage(userId, caseId, input);

    expect(second.userMessage.id).toBe(first.userMessage.id);
    expect(second.assistantMessage.id).toBe(first.assistantMessage.id);
    expect(fixture.generate).toHaveBeenCalledTimes(1);
  });

  it("retries only the assistant response for an existing persisted user message", async () => {
    const fixture = harness({
      generate: vi.fn()
        .mockRejectedValueOnce(new Error("provider unavailable"))
        .mockResolvedValueOnce({ content: "Which city?", provider: "groq", model: "model" }),
    });
    await fixture.service.sendMessage(userId, caseId, {
      content: "My employer dismissed me.",
      clientRequestId: requestId,
    }).catch(() => undefined);
    const userMessage = fixture.messages[0]!;

    const result = await fixture.service.retryAssistant(userId, caseId, userMessage.id);

    expect(result.userMessage.id).toBe(userMessage.id);
    expect(result.assistantMessage.inReplyToMessageId).toBe(userMessage.id);
    expect(fixture.messages.filter(({ role }) => role === "USER")).toHaveLength(1);
  });

  it("returns an existing reply on duplicate retry without invoking the provider again", async () => {
    const fixture = harness();
    const sent = await fixture.service.sendMessage(userId, caseId, {
      content: "My employer dismissed me.",
      clientRequestId: requestId,
    });

    const retried = await fixture.service.retryAssistant(userId, caseId, sent.userMessage.id);

    expect(retried.assistantMessage.id).toBe(sent.assistantMessage.id);
    expect(fixture.generate).toHaveBeenCalledTimes(1);
  });

  it("rejects a cross-user retry before calling the provider", async () => {
    const fixture = harness();
    const sent = await fixture.service.sendMessage(userId, caseId, {
      content: "My employer dismissed me.",
      clientRequestId: requestId,
    });

    await expect(fixture.service.retryAssistant(
      "66666666-6666-4666-8666-666666666666",
      caseId,
      sent.userMessage.id,
    )).rejects.toMatchObject({ code: "NOT_FOUND", status: 404 });
    expect(fixture.generate).toHaveBeenCalledTimes(1);
  });

  it("returns profile and summary warnings only after a reply is saved", async () => {
    const fixture = harness({ profileFails: true, summaryFails: true });
    const result = await fixture.service.sendMessage(userId, caseId, {
      content: "There was no notice.",
      clientRequestId: requestId,
    });

    expect(result.assistantMessage.content).toBe("Which city did this happen in?");
    expect(result.warnings).toEqual([
      "CASE_PROFILE_UPDATE_FAILED",
      "CONVERSATION_SUMMARY_UPDATE_FAILED",
    ]);
  });
});
