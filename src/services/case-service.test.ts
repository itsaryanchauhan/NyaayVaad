import { describe, expect, it } from "vitest";

import type { CaseRepository, CaseWithProfile } from "@/repositories/contracts";
import { CaseService } from "@/services/case-service";

const ownedCase: CaseWithProfile = {
  id: "d1434e45-72f8-43a3-93e1-04897673e56c",
  userId: "20539fe2-c17a-4415-acf4-aa84dfe96322",
  title: "Employment dispute",
  status: "INTAKE",
  createdAt: new Date("2026-09-20T00:00:00Z"),
  updatedAt: new Date("2026-09-20T00:00:00Z"),
  profile: null,
};

function repositoryWith(overrides: Partial<CaseRepository> = {}): CaseRepository {
  return {
    listByUser: async () => [],
    create: async () => ownedCase,
    findOwnedById: async () => ownedCase,
    getProfileOwned: async () => null,
    confirmProfileOwned: async () => ({ outcome: "NOT_FOUND" }),
    listMessagesOwned: async () => [],
    saveMessageOwned: async () => { throw new Error("unused"); },
    saveUserMessageOwned: async () => { throw new Error("unused"); },
    saveAssistantReplyOwned: async () => { throw new Error("unused"); },
    findAssistantReplyOwned: async () => null,
    findRetryableUserMessageOwned: async () => null,
    updateProfileAndStatusOwned: async () => { throw new Error("unused"); },
    getSummaryOwned: async () => null,
    getMessagesAfterOwned: async () => [],
    upsertSummaryOwned: async () => { throw new Error("unused"); },
    ...overrides,
  };
}

describe("CaseService ownership", () => {
  it("passes the authenticated user ID when listing cases", async () => {
    const seen: string[] = [];
    const service = new CaseService(repositoryWith({
      listByUser: async (userId) => {
        seen.push(userId);
        return [ownedCase];
      },
    }));

    const cases = await service.listCases(ownedCase.userId);

    expect(cases).toEqual([ownedCase]);
    expect(seen).toEqual([ownedCase.userId]);
  });

  it("scopes a case lookup by both user and case ID", async () => {
    const seen: Array<[string, string]> = [];
    const service = new CaseService(repositoryWith({
      findOwnedById: async (userId, caseId) => {
        seen.push([userId, caseId]);
        return ownedCase;
      },
    }));

    await service.getCase(ownedCase.userId, ownedCase.id);

    expect(seen).toEqual([[ownedCase.userId, ownedCase.id]]);
  });

  it("returns not found when another user's scoped lookup cannot see a case", async () => {
    const service = new CaseService(repositoryWith({ findOwnedById: async () => null }));

    await expect(
      service.getCase("c52fbc62-63c7-42b2-881e-fdf010f2bc52", ownedCase.id),
    ).rejects.toMatchObject({ code: "NOT_FOUND", status: 404 });
  });
});
