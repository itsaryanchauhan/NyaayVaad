import { describe, expect, it } from "vitest";

import type { CaseRepository, ConfirmProfileResult } from "@/repositories/contracts";
import { CaseConfirmationService } from "@/services/case-confirmation-service";

const input = {
  profileHash: "a".repeat(64),
  clientRequestId: "22222222-2222-4222-8222-222222222222",
};

function repository(result: ConfirmProfileResult): Pick<CaseRepository, "confirmProfileOwned"> {
  return {
    confirmProfileOwned: async () => result,
  };
}

describe("CaseConfirmationService", () => {
  it.each([
    ["NOT_FOUND", "NOT_FOUND", 404],
    ["NOT_READY", "CASE_NOT_READY", 409],
    ["STALE", "PROFILE_REVIEW_STALE", 409],
  ] as const)("maps %s without exposing another user's case", async (outcome, code, status) => {
    const service = new CaseConfirmationService(repository({ outcome }), 0.8);

    await expect(service.confirm("user-1", "case-1", input)).rejects.toMatchObject({
      code,
      status,
    });
  });

  it.each(["CONFIRMED", "EXISTING"] as const)(
    "returns the authoritative persisted confirmation for %s",
    async (outcome) => {
      const profile = { id: "profile-1" } as never;
      const message = { id: "message-1" } as never;
      const service = new CaseConfirmationService(
        repository({ outcome, profile, message }),
        0.8,
        () => new Date("2026-09-28T10:00:00.000Z"),
      );

      await expect(service.confirm("user-1", "case-1", input)).resolves.toEqual({
        profile,
        message,
        status: "READY_FOR_RESEARCH",
        existing: outcome === "EXISTING",
      });
    },
  );
});
