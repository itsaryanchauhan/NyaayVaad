import { describe, expect, it } from "vitest";

import {
  hashIntakeProfile,
  isProfileConfirmed,
  isReadyForReview,
} from "@/domain/intake-review";

const completeProfile = {
  issue: "Fixed-term tenancy dispute",
  issueConfidence: 0.9,
  jurisdiction: "Delhi, India",
  jurisdictionConfidence: 0.95,
  facts: "The landlord requested a rent increase during a fixed term.",
  factsConfidence: 0.9,
  desiredOutcome: "Understand available remedies",
  desiredOutcomeConfidence: 0.85,
  completenessScore: 0.9,
  confirmedAt: null,
  confirmedHash: null,
};

describe("intake review state", () => {
  it("requires every core field even if a stored score is high", () => {
    expect(isReadyForReview({ ...completeProfile, jurisdiction: null }, 0.8)).toBe(false);
    expect(isReadyForReview({ ...completeProfile, facts: " " }, 0.8)).toBe(false);
  });
  it("distinguishes extraction readiness from user confirmation", () => {
    expect(isReadyForReview(completeProfile, 0.8)).toBe(true);
    expect(isProfileConfirmed(completeProfile)).toBe(false);

    const confirmed = {
      ...completeProfile,
      confirmedAt: new Date("2026-09-28T00:00:00.000Z"),
      confirmedHash: hashIntakeProfile(completeProfile),
    };
    expect(isProfileConfirmed(confirmed)).toBe(true);
  });

  it("invalidates confirmation when a confirmable field changes", () => {
    const confirmed = {
      ...completeProfile,
      confirmedAt: new Date("2026-09-28T00:00:00.000Z"),
      confirmedHash: hashIntakeProfile(completeProfile),
    };

    expect(isProfileConfirmed({ ...confirmed, jurisdiction: "Mumbai, India" })).toBe(false);
  });

  it("uses only the four confirmable fields for a deterministic hash", () => {
    const changedConfidenceOnly = { ...completeProfile, completenessScore: 0.81 };
    expect(hashIntakeProfile(completeProfile)).toBe(hashIntakeProfile(changedConfidenceOnly));
    expect(hashIntakeProfile(completeProfile)).toMatch(/^[a-f0-9]{64}$/);
  });
});
