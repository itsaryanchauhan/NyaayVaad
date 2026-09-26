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

  return (
    <AppShell name={profile.name}>
      <main className="dashboard-page">
        <div className="page-heading"><div><p className="section-label">Your matters</p><h1>Case files</h1><p>Each conversation and case profile is saved here.</p></div><CreateCaseForm /></div>
        <CaseList cases={cases} />
      </main>
    </AppShell>
  );
}
