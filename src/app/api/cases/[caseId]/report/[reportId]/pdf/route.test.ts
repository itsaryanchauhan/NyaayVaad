import { beforeEach, describe, expect, it, vi } from "vitest";

import { AppError } from "@/domain/errors";

const mocks = vi.hoisted(() => ({
  requireUser: vi.fn(),
  getReport: vi.fn(),
  renderPdf: vi.fn(),
}));

vi.mock("@/lib/auth/user", () => ({ requireUser: mocks.requireUser }));
vi.mock("@/services/container", () => ({
  createServices: () => ({
    reportJobService: { getReport: mocks.getReport },
    reportRenderer: { renderPdf: mocks.renderPdf },
  }),
}));

import { GET } from "@/app/api/cases/[caseId]/report/[reportId]/pdf/route";

const caseId = "11111111-1111-4111-8111-111111111111";
const reportId = "22222222-2222-4222-8222-222222222222";

describe("report PDF route", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireUser.mockResolvedValue({ id: "user-1" });
  });

  it("does not invoke the renderer when the owner-scoped report lookup is denied", async () => {
    mocks.getReport.mockRejectedValue(new AppError("NOT_FOUND", "Report not found.", 404));

    const response = await GET(new Request("http://localhost"), {
      params: Promise.resolve({ caseId, reportId }),
    });

    expect(response.status).toBe(404);
    expect(mocks.getReport).toHaveBeenCalledWith("user-1", caseId, reportId);
    expect(mocks.renderPdf).not.toHaveBeenCalled();
  });

  it("returns private PDF bytes only after an owned report resolves", async () => {
    mocks.getReport.mockResolvedValue({ id: reportId, version: 3 });
    mocks.renderPdf.mockResolvedValue(new TextEncoder().encode("%PDF-test"));

    const response = await GET(new Request("http://localhost"), {
      params: Promise.resolve({ caseId, reportId }),
    });

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("application/pdf");
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(response.headers.get("content-disposition")).toContain("v3");
  });
});
