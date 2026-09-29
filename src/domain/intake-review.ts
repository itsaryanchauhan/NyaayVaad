import { createHash } from "node:crypto";

import type { CaseProfileState } from "@/domain/case-profile";
import { z } from "zod";

export const confirmCaseProfileSchema = z.object({
  profileHash: z.string().regex(/^[a-f0-9]{64}$/),
  clientRequestId: z.uuid(),
}).strict();

export type ConfirmCaseProfileInput = z.infer<typeof confirmCaseProfileSchema>;

export type ConfirmableProfile = Pick<
  CaseProfileState,
  "issue" | "jurisdiction" | "facts" | "desiredOutcome"
>;

export interface ProfileConfirmationState extends ConfirmableProfile {
  confirmedAt: Date | string | null;
  confirmedHash: string | null;
}

export function hashIntakeProfile(profile: ConfirmableProfile): string {
  return createHash("sha256").update(JSON.stringify({
    issue: profile.issue,
    jurisdiction: profile.jurisdiction,
    facts: profile.facts,
    desiredOutcome: profile.desiredOutcome,
  })).digest("hex");
}

export function isReadyForReview(
  profile: Pick<CaseProfileState, "completenessScore">,
  threshold: number,
): boolean {
  return profile.completenessScore >= threshold;
}

export function isProfileConfirmed(profile: ProfileConfirmationState): boolean {
  return Boolean(profile.confirmedAt) &&
    profile.confirmedHash === hashIntakeProfile(profile);
}
