import type { CaseProfileState } from "@/domain/case-profile";
import type { CaseStatusValue } from "@/repositories/contracts";

interface CaseProfilePanelProps {
  profile: CaseProfileState;
  status: CaseStatusValue;
}

const fields: Array<{ label: string; value: keyof CaseProfileState; confidence: keyof CaseProfileState }> = [
  { label: "Issue", value: "issue", confidence: "issueConfidence" },
  { label: "Jurisdiction", value: "jurisdiction", confidence: "jurisdictionConfidence" },
  { label: "Key facts", value: "facts", confidence: "factsConfidence" },
  { label: "Desired outcome", value: "desiredOutcome", confidence: "desiredOutcomeConfidence" },
];

export function CaseProfilePanel({ profile, status }: CaseProfilePanelProps) {
  const percent = Math.round(profile.completenessScore * 100);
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
          <h2>{percent}% complete</h2>
        </div>
        <span className={`status-badge ${status !== "INTAKE" ? "ready" : ""}`}>
          {statusLabel}
        </span>
      </div>
      <div className="progress-track" aria-label={`${percent}% complete`}>
        <span style={{ width: `${percent}%` }} />
      </div>
      {status === "READY_FOR_RESEARCH" ? (
        <p className="readiness-note">
          Your case profile contains enough information to begin legal research.
        </p>
      ) : (
        <p className="profile-note">The profile updates as the conversation becomes clearer.</p>
      )}
      <dl className="profile-fields">
        {fields.map((field) => {
          const value = profile[field.value];
          const confidence = profile[field.confidence];
          return (
            <div key={field.label}>
              <dt>{field.label}</dt>
              <dd className={typeof value === "string" && value ? "" : "empty-value"}>
                {typeof value === "string" && value ? value : "Not clear yet"}
              </dd>
              {typeof value === "string" && value && typeof confidence === "number" ? (
                <span className="confidence">{Math.round(confidence * 100)}% confidence</span>
              ) : null}
            </div>
          );
        })}
      </dl>
    </aside>
  );
}
