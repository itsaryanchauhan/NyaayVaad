import { beforeEach, describe, expect, it, vi } from "vitest";

import { AppError } from "@/domain/errors";

const mocks = vi.hoisted(() => ({
  requireUser: vi.fn(),
  confirm: vi.fn(),
}));

vi.mock("@/lib/auth/user", () => ({ requireUser: mocks.requireUser }));
vi.mock("@/services/container", () => ({
  createServices: () => ({
    caseConfirmationService: { confirm: mocks.confirm },
  }),
}));

import { POST } from "@/app/api/cases/[caseId]/confirmation/route";

const caseId = "11111111-1111-4111-8111-111111111111";
const input = {
  profileHash: "a".repeat(64),
  clientRequestId: "22222222-2222-4222-8222-222222222222",
};

function request(body: unknown) {
  return new Request(`http://localhost/api/cases/${caseId}/confirmation`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("case confirmation route", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireUser.mockResolvedValue({ id: "user-1" });
  });

  it("requires authentication and validates route and body input", async () => {
    mocks.requireUser.mockRejectedValueOnce(
      new AppError("UNAUTHENTICATED", "Authentication is required.", 401),
    );
    expect((await POST(request(input), { params: Promise.resolve({ caseId }) })).status).toBe(401);

    expect((await POST(request(input), {
      params: Promise.resolve({ caseId: "bad-id" }),
    })).status).toBe(400);

    expect((await POST(request({ ...input, userId: "attacker" }), {
      params: Promise.resolve({ caseId }),
    })).status).toBe(400);
    expect(mocks.confirm).not.toHaveBeenCalled();
  });

  it("passes only the authenticated owner and validated confirmation", async () => {
    const result = { status: "READY_FOR_RESEARCH", existing: false };
    mocks.confirm.mockResolvedValue(result);

    const response = await POST(request(input), { params: Promise.resolve({ caseId }) });

    expect(response.status).toBe(200);
    expect(mocks.confirm).toHaveBeenCalledWith("user-1", caseId, input);
    await expect(response.json()).resolves.toEqual({ data: result });
  });

  it("preserves owner-scoped not-found errors", async () => {
    mocks.confirm.mockRejectedValue(new AppError("NOT_FOUND", "Case not found.", 404));

    const response = await POST(request(input), { params: Promise.resolve({ caseId }) });

    expect(response.status).toBe(404);
  });
});
