import { describe, expect, it } from "vitest";

import type { CaseDocumentRecord } from "@/repositories/contracts";
import { CaseDocumentService } from "@/services/case-document-service";

const now = new Date("2026-09-28T00:00:00.000Z");
const extracted = {
  originalName: "lease.txt",
  mediaType: "text/plain",
  byteSize: 30,
  textHash: "a".repeat(64),
  extractedText: "Rent is fixed for three years.",
};
const saved: CaseDocumentRecord = { id: "doc-1", caseId: "case-1", ...extracted, createdAt: now, updatedAt: now };

function service(saveResult: CaseDocumentRecord | null = saved) {
  const repository = {
    saveOwned: async () => saveResult,
    listOwned: async () => saveResult ? [saveResult] : null,
  };
  const extraction = { extract: async () => extracted };
  return new CaseDocumentService(repository, extraction);
}

describe("CaseDocumentService", () => {
  it("returns safe metadata without exposing extracted private text", async () => {
    const result = await service().uploadOwned("user-1", "case-1", {
      name: "lease.txt", type: "text/plain", bytes: new Uint8Array([1]),
    });
    expect(result).toEqual({
      id: "doc-1", caseId: "case-1", originalName: "lease.txt",
      mediaType: "text/plain", byteSize: 30, createdAt: now,
    });
    expect(result).not.toHaveProperty("extractedText");
  });

  it("hides an unowned case as not found", async () => {
    await expect(service(null).uploadOwned("other-user", "case-1", {
      name: "lease.txt", type: "text/plain", bytes: new Uint8Array([1]),
    })).rejects.toMatchObject({ code: "NOT_FOUND", status: 404 });
  });
});
