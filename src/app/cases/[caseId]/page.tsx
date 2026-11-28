import { ArrowLeft, Lock } from "lucide-react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { CaseWorkspace } from "@/components/chat/case-workspace";
import { AppShell } from "@/components/layout/app-shell";
import { caseIdSchema } from "@/domain/cases";
import { AppError } from "@/domain/errors";
import { hashIntakeProfile } from "@/domain/intake-review";
import { requireUser } from "@/lib/auth/user";
import { createServices } from "@/services/container";

export const dynamic = "force-dynamic";

export default async function CasePage({ params }: { params: Promise<{ caseId: string }> }) {
  const user = await requireUser();
  const services = createServices();
  const profileRecord = await services.profileRepository.findByUserId(user.id);
  if (!profileRecord?.onboardingDone) redirect("/onboarding");

  const parsedCaseId = caseIdSchema.safeParse((await params).caseId);
  if (!parsedCaseId.success) notFound();
  const caseId = parsedCaseId.data;
  const [caseRecord, messages, research, report] = await Promise.all([
    services.caseService.getCase(user.id, caseId),
    services.caseService.getMessages(user.id, caseId),
    services.researchJobService.getView(user.id, caseId),
    services.reportJobService.getView(user.id, caseId),
  ]).catch((error: unknown) => {
    if (error instanceof AppError && error.status === 404) notFound();
    throw error;
  });
  if (!caseRecord.profile) notFound();

  return (
    <AppShell name={profileRecord.name}>
      <main className="case-page">
        <div className="case-titlebar">
          <div>
            <Link className="case-back-link" href="/dashboard">
              <ArrowLeft size={14} aria-hidden="true" />
              <span>Back to cases</span>
            </Link>
            <h1>{caseRecord.title}</h1>
          </div>
          <span className="privacy-note">
            <Lock size={12} aria-hidden="true" />
            <span>Private to your account</span>
          </span>
        </div>
        <CaseWorkspace
          caseId={caseId}
          initialMessages={messages.map((message) => ({ ...message, createdAt: message.createdAt.toISOString() }))}
          initialProfile={caseRecord.profile}
          initialProfileHash={hashIntakeProfile(caseRecord.profile)}
          initialStatus={caseRecord.status}
          initialResearch={research ? {
            ...research,
            job: {
              ...research.job,
              createdAt: research.job.createdAt.toISOString(),
              updatedAt: research.job.updatedAt.toISOString(),
              startedAt: research.job.startedAt?.toISOString() ?? null,
              completedAt: research.job.completedAt?.toISOString() ?? null,
              leaseExpiresAt: research.job.leaseExpiresAt?.toISOString() ?? null,
            },
            result: research.result ? {
              ...research.result,
              completedAt: research.result.completedAt.toISOString(),
              documents: research.result.documents.map((document) => ({
                ...document,
                decisionDate: document.decisionDate?.toISOString() ?? null,
              })),
            } : null,
          } : null}
          initialReport={{
            ...report,
            job: report.job ? {
              ...report.job,
              createdAt: report.job.createdAt.toISOString(),
              updatedAt: report.job.updatedAt.toISOString(),
              startedAt: report.job.startedAt?.toISOString() ?? null,
              completedAt: report.job.completedAt?.toISOString() ?? null,
              leaseExpiresAt: report.job.leaseExpiresAt?.toISOString() ?? null,
            } : null,
            latestReport: report.latestReport ? {
              ...report.latestReport,
              createdAt: report.latestReport.createdAt.toISOString(),
            } : null,
            versions: report.versions.map((version) => ({
              ...version,
              createdAt: version.createdAt.toISOString(),
            })),
          }}
        />
      </main>
    </AppShell>
  );
}
