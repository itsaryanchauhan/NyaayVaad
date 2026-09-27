import { beforeEach, describe, expect, it, vi } from "vitest";

import { AppError } from "@/domain/errors";

const mocks = vi.hoisted(() => ({
  requireUser: vi.fn(),
  retryAssistant: vi.fn(),
}));

vi.mock("@/lib/auth/user", () => ({ requireUser: mocks.requireUser }));
vi.mock("@/services/container", () => ({
  createServices: () => ({
    chatService: { retryAssistant: mocks.retryAssistant },
  }),
}));

import { POST } from "@/app/api/cases/[caseId]/messages/[messageId]/retry/route";

const caseId = "11111111-1111-4111-8111-111111111111";
const messageId = "22222222-2222-4222-8222-222222222222";

describe("assistant retry route", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireUser.mockResolvedValue({ id: "user-1" });
  });

  it("requires authentication and valid case/message ids", async () => {
    mocks.requireUser.mockRejectedValueOnce(
      new AppError("UNAUTHENTICATED", "Authentication is required.", 401),
    );
    const unauthenticated = await POST(new Request("http://localhost"), {
      params: Promise.resolve({ caseId, messageId }),
    });
    expect(unauthenticated.status).toBe(401);

    mocks.requireUser.mockResolvedValue({ id: "user-1" });
    const badCase = await POST(new Request("http://localhost"), {
      params: Promise.resolve({ caseId: "bad", messageId }),
    });
    expect(badCase.status).toBe(400);

    const badMessage = await POST(new Request("http://localhost"), {
      params: Promise.resolve({ caseId, messageId: "bad" }),
    });
    expect(badMessage.status).toBe(400);
    expect(mocks.retryAssistant).not.toHaveBeenCalled();
  });

  it("uses only authenticated route ids and ignores request payload content", async () => {
    const result = { assistantMessage: { id: "reply" }, profile: {}, status: "INTAKE", warnings: [] };
    mocks.retryAssistant.mockResolvedValue(result);
    const request = new Request("http://localhost", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        userId: "attacker",
        caseId: "attacker-case",
        messageId: "attacker-message",
        content: "replace the user's message",
      }),
    });

    const response = await POST(request, {
      params: Promise.resolve({ caseId, messageId }),
    });

    expect(response.status).toBe(200);
    expect(mocks.retryAssistant).toHaveBeenCalledWith("user-1", caseId, messageId);
    await expect(response.json()).resolves.toEqual({ data: result });
  });

  it("preserves owner-scoped service denial", async () => {
    mocks.retryAssistant.mockRejectedValue(new AppError("NOT_FOUND", "Message not found.", 404));

    const response = await POST(new Request("http://localhost"), {
      params: Promise.resolve({ caseId, messageId }),
    });

    expect(response.status).toBe(404);
  });
});
