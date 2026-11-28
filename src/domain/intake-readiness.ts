import type { CaseProfileState } from "@/domain/case-profile";

export function isReadyForReview(
  profile: Pick<CaseProfileState, "issue" | "jurisdiction" | "facts" | "desiredOutcome" | "completenessScore">,
  threshold = 0.8,
): boolean {
  return profile.completenessScore >= threshold &&
    [profile.issue, profile.jurisdiction, profile.facts, profile.desiredOutcome]
      .every((value) => Boolean(value?.trim()));
}
