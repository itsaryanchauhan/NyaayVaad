import { redirect } from "next/navigation";

import { CaseList } from "@/components/cases/case-list";
import { CreateCaseForm } from "@/components/cases/create-case-form";
import { AppShell } from "@/components/layout/app-shell";
import { requireUser } from "@/lib/auth/user";
import { createServices } from "@/services/container";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const user = await requireUser();
  const services = createServices();
  const profile = await services.profileRepository.findByUserId(user.id);
  if (!profile?.onboardingDone) redirect("/onboarding");
  const cases = await services.caseService.listCases(user.id);

  const researchReadyCount = cases.filter((item) =>
    ["READY_FOR_RESEARCH", "RESEARCHING", "RESEARCH_COMPLETE"].includes(item.status),
  ).length;
  const completedReportsCount = cases.filter((item) => item.status === "REPORT_COMPLETE").length;

  return (
    <AppShell name={profile.name}>
      <main className="dashboard-page">
        <div className="bp-section-bar" style={{ marginBottom: "1.25rem" }}>
          <span className="bp-notch-tab">MATTER INDEX // PRIVATE LEDGER</span>
          <span className="bp-bar-rule" aria-hidden="true" />
          <span className="bp-bar-code">{cases.length} RECORDS</span>
        </div>
        <div className="page-heading">
          <div>
            <p className="section-label">Your matters</p>
            <h1>Case files</h1>
            <p>Each conversation, confirmed profile, and verified report is saved here.</p>
          </div>
          <CreateCaseForm />
        </div>
        {cases.length > 0 ? (
          <div className="dashboard-stats" aria-label="Workspace summary">
            <div className="dashboard-stat-card">
              <span>Total matters</span>
              <strong>{cases.length}</strong>
            </div>
            <div className="dashboard-stat-card">
              <span>In research pipeline</span>
              <strong>{researchReadyCount}</strong>
            </div>
            <div className="dashboard-stat-card">
              <span>Verified reports</span>
              <strong>{completedReportsCount}</strong>
            </div>
          </div>
        ) : null}
        <CaseList cases={cases} />
      </main>
    </AppShell>
  );
}
