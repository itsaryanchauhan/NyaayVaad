import { beforeEach, describe, expect, it, vi } from "vitest";

import { AppError } from "@/domain/errors";
import { ChatDeliveryError } from "@/domain/messages";

const mocks = vi.hoisted(() => ({
  requireUser: vi.fn(),
  sendMessage: vi.fn(),
  getMessages: vi.fn(),
}));

vi.mock("@/lib/auth/user", () => ({ requireUser: mocks.requireUser }));
vi.mock("@/services/container", () => ({
  createServices: () => ({
    chatService: { sendMessage: mocks.sendMessage },
    caseService: { getMessages: mocks.getMessages },
  }),
}));

import { POST } from "@/app/api/cases/[caseId]/messages/route";

const caseId = "11111111-1111-4111-8111-111111111111";
const clientRequestId = "22222222-2222-4222-8222-222222222222";
const persistedUserMessage = {
  id: "33333333-3333-4333-8333-333333333333",
  caseId,
  role: "USER" as const,
  content: "I was dismissed.",
  provider: null,
  model: null,
  clientRequestId,
  inReplyToMessageId: null,
  createdAt: new Date("2026-09-26T00:00:00.000Z"),
};

function request(body: unknown) {
  return new Request("http://localhost/api/cases/case/messages", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("case messages route", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireUser.mockResolvedValue({ id: "user-1" });
  });

  it("rejects unauthenticated, invalid case, and invalid body requests", async () => {
    mocks.requireUser.mockRejectedValueOnce(
      new AppError("UNAUTHENTICATED", "Authentication is required.", 401),
    );
    const unauthenticated = await POST(request({}), {
      params: Promise.resolve({ caseId }),
    });
    expect(unauthenticated.status).toBe(401);

    mocks.requireUser.mockResolvedValue({ id: "user-1" });
    const badCase = await POST(request({ content: "x", clientRequestId }), {
      params: Promise.resolve({ caseId: "bad-id" }),
    });
    expect(badCase.status).toBe(400);

    const badBody = await POST(request({ content: "x" }), {
      params: Promise.resolve({ caseId }),
    });
    expect(badBody.status).toBe(400);
    expect(mocks.sendMessage).not.toHaveBeenCalled();
  });

  it("passes only authenticated ownership context and validated input to the service", async () => {
    const result = {
      userMessage: persistedUserMessage,
      assistantMessage: { ...persistedUserMessage, id: crypto.randomUUID(), role: "ASSISTANT" },
      profile: {},
      status: "INTAKE",
      warnings: [],
    };
    mocks.sendMessage.mockResolvedValue(result);

    const response = await POST(request({
      content: "  I was dismissed.  ",
      clientRequestId,
      userId: "attacker-controlled",
    }), { params: Promise.resolve({ caseId }) });

    expect(response.status).toBe(400);
    expect(mocks.sendMessage).not.toHaveBeenCalled();

    const valid = await POST(request({ content: "  I was dismissed.  ", clientRequestId }), {
      params: Promise.resolve({ caseId }),
    });
    expect(valid.status).toBe(201);
    expect(mocks.sendMessage).toHaveBeenCalledWith("user-1", caseId, {
      content: "I was dismissed.",
      clientRequestId,
      attachmentIds: [],
    });
    await expect(valid.json()).resolves.toEqual({ data: JSON.parse(JSON.stringify(result)) });
  });

  it("returns the owner-scoped not-found error from the service", async () => {
    mocks.sendMessage.mockRejectedValue(new AppError("NOT_FOUND", "Case not found.", 404));

    const response = await POST(request({ content: "private", clientRequestId }), {
      params: Promise.resolve({ caseId }),
    });

    expect(response.status).toBe(404);
  });

  it("serializes only safe delivery metadata and the authoritative persisted user row", async () => {
    mocks.sendMessage.mockRejectedValue(new ChatDeliveryError(persistedUserMessage, {
      code: "PROVIDER_RATE_LIMITED",
      message: "The AI service is busy. Please retry shortly.",
      retryable: true,
      status: 429,
    }));

    const response = await POST(request({ content: "I was dismissed.", clientRequestId }), {
      params: Promise.resolve({ caseId }),
    });

    expect(response.status).toBe(429);
    await expect(response.json()).resolves.toEqual({
      error: {
        code: "PROVIDER_RATE_LIMITED",
        message: "The AI service is busy. Please retry shortly.",
        retryable: true,
      },
      persistedUserMessage: JSON.parse(JSON.stringify(persistedUserMessage)),
    });
  });
});
