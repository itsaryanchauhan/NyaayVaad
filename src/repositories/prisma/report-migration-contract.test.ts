import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

const migration = readFileSync(
  join(
    process.cwd(),
    "prisma/migrations/20260926000000_milestone_3_reports/migration.sql",
  ),
  "utf8",
);

describe("Milestone 3 migration contract", () => {
  it("adds the report lifecycle and durable lease tables", () => {
    expect(migration).toContain("'GENERATING_REPORT'");
    expect(migration).toContain("'REPORT_COMPLETE'");
    expect(migration).toContain("'REPORT_FAILED'");
    expect(migration).toContain('CREATE TABLE "ReportJob"');
    expect(migration).toContain('CREATE TABLE "ReportAttempt"');
    expect(migration).toContain('CONSTRAINT "ReportJob_lease_check"');
  });

  it("preserves exact evidence snapshots and immutable citation provenance", () => {
    expect(migration).toContain('CREATE TABLE "ReportAttemptEvidence"');
    expect(migration).toContain(
      '"ReportAttemptEvidence_reportAttemptId_evidenceKey_key"',
    );
    expect(migration).toContain('CREATE TABLE "ReportCitation"');
    expect(migration).toContain(
      '"ReportCitation_reportAttemptId_researchEvidenceId_fkey"',
    );
    expect(migration.match(/DEFERRABLE INITIALLY DEFERRED/g)).toHaveLength(3);
  });

  it("versions reports and allows only one current report per case", () => {
    expect(migration).toContain('CREATE TABLE "LegalReport"');
    expect(migration).toContain('"LegalReport_caseId_version_key"');
    expect(migration).toContain(
      'CREATE UNIQUE INDEX "LegalReport_one_current_per_case"',
    );
    expect(migration).toContain('WHERE "isCurrent" = true');
  });

  it("enables owner-following RLS for every new user-owned table", () => {
    for (const table of [
      "ReportJob",
      "ReportAttempt",
      "ReportAttemptEvidence",
      "LegalReport",
      "ReportSection",
      "ReportContentBlock",
      "ReportClaim",
      "ReportCitation",
    ]) {
      expect(migration).toContain(`ALTER TABLE "${table}" ENABLE ROW LEVEL SECURITY`);
    }
    expect(migration).toContain('CREATE POLICY "reports_follow_case_owner"');
  });
});
