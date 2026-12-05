"use client";

import type { CaseProfileState } from "@/domain/case-profile";

export function IntakeReviewCard({
  profile,
  profileHash,
  pending,
  onConfirm,
}: {
  profile: CaseProfileState;
  profileHash: string;
  pending: boolean;
  onConfirm(profileHash: string): void;
}) {
  return (
    <aside className="workflow-card" aria-label="Review case details">
      <p className="section-label">Please review</p>
      <h3>Is this understanding accurate?</h3>
      <dl className="review-fields">
        <div><dt>Issue</dt><dd>{profile.issue}</dd></div>
        <div><dt>Jurisdiction</dt><dd>{profile.jurisdiction}</dd></div>
        <div><dt>Key facts</dt><dd>{profile.facts}</dd></div>
        <div><dt>Desired outcome</dt><dd>{profile.desiredOutcome}</dd></div>
      </dl>
      <p className="review-caveat">
        Check names, dates, amounts, notices and earlier court steps. If any detail is unknown, say so rather than guessing.
      </p>
      <p>Confirm below, or send a correction in the chat.</p>
      <button className="primary-button" type="button" disabled={pending} onClick={() => onConfirm(profileHash)}>
        {pending ? "Confirming…" : "Confirm these details"}
      </button>
    </aside>
  );
}
