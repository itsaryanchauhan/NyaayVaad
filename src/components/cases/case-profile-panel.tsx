import type { CaseProfileState } from "@/domain/case-profile";
import { isReadyForReview } from "@/domain/intake-readiness";
import type { CaseStatusValue } from "@/repositories/contracts";

interface CaseProfilePanelProps {
  profile: CaseProfileState;
  status: CaseStatusValue;
}

const fields: Array<{ label: string; value: "issue" | "jurisdiction" | "facts" | "desiredOutcome" }> = [
  { label: "Issue", value: "issue" },
  { label: "Jurisdiction", value: "jurisdiction" },
  { label: "Key facts", value: "facts" },
  { label: "Desired outcome", value: "desiredOutcome" },
];

export function CaseProfilePanel({ profile, status }: CaseProfilePanelProps) {
  const missingFields = fields.filter((field) => !profile[field.value]?.trim());
  const readyForReview = isReadyForReview(profile);
  const progressRatio = Math.max(0, Math.min(1, profile.completenessScore));
  const heading =
    status !== "INTAKE"
      ? "Details confirmed"
      : readyForReview
        ? "Ready for your review"
        : profile.completenessScore === 0
          ? "Tell us what happened"
          : profile.completenessScore < 0.4
            ? "Initial details captured"
            : "More detail needed";
  const statusLabel = {
    INTAKE: "Building profile",
    READY_FOR_RESEARCH: "Intake ready",
    RESEARCHING: "Researching",
    RESEARCH_COMPLETE: "Research complete",
    RESEARCH_FAILED: "Research needs retry",
    GENERATING_REPORT: "Generating report",
    REPORT_COMPLETE: "Report complete",
    REPORT_FAILED: "Report needs retry",
  }[status];

  return (
    <aside className="profile-panel" aria-label="Case understanding">
      <div className="profile-heading">
        <div>
          <p className="section-label">Case understanding</p>
          <h2>{heading}</h2>
        </div>
        <span className={`status-badge ${status !== "INTAKE" ? "ready" : ""}`}>{statusLabel}</span>
      </div>
      <div className="progress-track" aria-hidden="true">
        <span style={{ width: `${Math.round(progressRatio * 100)}%` }} />
      </div>
      {status === "READY_FOR_RESEARCH" ? (
        <p className="readiness-note">
          Your case profile contains enough information to begin legal research.
        </p>
      ) : (
        <p className="profile-note">
          {status !== "INTAKE"
            ? "These are the details confirmed for research."
            : readyForReview
              ? "Review these details and confirm or correct them in chat before research begins."
              : "Clarify who is involved, what happened and when, relevant amounts or terms, and what has happened so far. Tell us what evidence you have; it is okay to say something is unknown or unavailable."}
        </p>
      )}
      {status === "INTAKE" && missingFields.length > 0 ? (
        <p className="profile-note">{missingFields.map((field) => field.label).join(", ")} still needs clarification.</p>
      ) : null}
      <dl className="profile-fields">
        {fields.map((field) => {
          const value = profile[field.value];
          return (
            <div key={field.label}>
              <dt>{field.label}</dt>
              <dd className={typeof value === "string" && value ? "" : "empty-value"}>
                {typeof value === "string" && value ? value : "Not clear yet"}
              </dd>
            </div>
          );
        })}
      </dl>
    </aside>
  );
}
