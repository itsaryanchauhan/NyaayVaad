import { beforeEach, describe, expect, it, vi } from "vitest";

import { AppError } from "@/domain/errors";
import { hashIntakeProfile } from "@/domain/intake-review";

const mocks = vi.hoisted(() => ({ requireUser: vi.fn(), getCase: vi.fn() }));
vi.mock("@/lib/auth/user", () => ({ requireUser: mocks.requireUser }));
vi.mock("@/services/container", () => ({
  createServices: () => ({ caseService: { getCase: mocks.getCase } }),
}));

import { GET } from "@/app/api/cases/[caseId]/route";

const caseId = "11111111-1111-4111-8111-111111111111";
const context = { params: Promise.resolve({ caseId }) };
const request = new Request(`http://localhost/api/cases/${caseId}`);

describe("case restoration route", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.requireUser.mockResolvedValue({ id: "owner-1" });
  });

  it("preserves the owned case response and includes the current confirmation hash", async () => {
    const profile = { issue: "Wages", jurisdiction: "Delhi", facts: "Bonus unpaid", desiredOutcome: "Payment" };
    const record = { id: caseId, title: "Wage dispute", status: "INTAKE", profile };
    mocks.getCase.mockResolvedValue(record);
    const response = await GET(request, context);
    expect(response.status).toBe(200);
    expect(mocks.getCase).toHaveBeenCalledWith("owner-1", caseId);
    await expect(response.json()).resolves.toEqual({ data: { ...record, profileHash: hashIntakeProfile(profile) } });
  });

  it("does not expose another owner's case or hash", async () => {
    mocks.getCase.mockRejectedValue(new AppError("NOT_FOUND", "Case not found.", 404));
    const response = await GET(request, context);
    expect(response.status).toBe(404);
    expect(await response.json()).not.toHaveProperty("data");
  });
});
