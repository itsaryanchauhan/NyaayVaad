import { beforeEach, describe, expect, it, vi } from "vitest";

import { AppError } from "@/domain/errors";

const mocks = vi.hoisted(() => ({ requireUser: vi.fn(), uploadOwned: vi.fn(), listOwned: vi.fn() }));
vi.mock("@/lib/auth/user", () => ({ requireUser: mocks.requireUser }));
vi.mock("@/services/container", () => ({ createServices: () => ({ caseDocumentService: mocks }) }));

import { POST } from "@/app/api/cases/[caseId]/documents/route";

const caseId = "11111111-1111-4111-8111-111111111111";

function request(files: File[]) {
  const body = new FormData();
  for (const file of files) body.append("file", file);
  return new Request(`http://localhost/api/cases/${caseId}/documents`, { method: "POST", body });
}

describe("case documents route", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireUser.mockResolvedValue({ id: "user-1" });
  });

  it("requires auth and exactly one file", async () => {
    mocks.requireUser.mockRejectedValueOnce(new AppError("UNAUTHENTICATED", "Authentication required.", 401));
    expect((await POST(request([]), { params: Promise.resolve({ caseId }) })).status).toBe(401);
    expect((await POST(request([]), { params: Promise.resolve({ caseId }) })).status).toBe(400);
    expect((await POST(request([
      new File(["one"], "one.txt", { type: "text/plain" }),
      new File(["two"], "two.txt", { type: "text/plain" }),
    ]), { params: Promise.resolve({ caseId }) })).status).toBe(400);
  });

  it("uses the authenticated owner and returns only safe service metadata", async () => {
    const result = { id: "doc-1", originalName: "lease.txt", mediaType: "text/plain", byteSize: 31 };
    mocks.uploadOwned.mockResolvedValue(result);
    const response = await POST(request([
      new File(["Rent is fixed for three years."], "lease.txt", { type: "text/plain" }),
    ]), { params: Promise.resolve({ caseId }) });

    expect(response.status).toBe(201);
    expect(mocks.uploadOwned).toHaveBeenCalledWith("user-1", caseId, expect.objectContaining({
      name: "lease.txt", type: "text/plain",
    }));
    await expect(response.json()).resolves.toEqual({ data: result });
  });
});
