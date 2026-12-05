import { ArrowLeft, Download, ExternalLink } from "lucide-react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { CitationLink } from "@/components/reports/citation-link";
import { ReportLimitations, ReportSourceSelectionRationale } from "@/components/reports/report-limitations";
import { AppShell } from "@/components/layout/app-shell";
import { caseIdSchema } from "@/domain/cases";
import { AppError } from "@/domain/errors";
import { requireUser } from "@/lib/auth/user";
import { REPORT_DISCLAIMER } from "@/reports/constants";
import { buildCitationPresentation } from "@/services/citation-service";
import { createServices } from "@/services/container";

export const dynamic = "force-dynamic";

export default async function ReportPage({
  params,
  searchParams,
}: {
  params: Promise<{ caseId: string }>;
  searchParams: Promise<{ reportId?: string }>;
}) {
  const user = await requireUser();
  const services = createServices();
  const profile = await services.profileRepository.findByUserId(user.id);
  if (!profile?.onboardingDone) redirect("/onboarding");

  const parsedCaseId = caseIdSchema.safeParse((await params).caseId);
  if (!parsedCaseId.success) notFound();
  const requestedReportIdRaw = (await searchParams).reportId;
  const requestedReportId = requestedReportIdRaw ? caseIdSchema.safeParse(requestedReportIdRaw) : null;
  if (requestedReportId && !requestedReportId.success) notFound();
  const view = await services.reportJobService
    .getView(user.id, parsedCaseId.data, requestedReportId?.data)
    .catch((error: unknown) => {
      if (error instanceof AppError && error.status === 404) notFound();
      throw error;
    });
  const report = view.latestReport;
  if (!report) notFound();

  const supersededVersion = view.versions.find(
    (version) => !report.isCurrent && version.isCurrent && version.id !== report.id,
  );
  const citations = buildCitationPresentation(report);
  const claimCitations = citations.citationNumbersByClaim;

  return (
    <AppShell name={profile.name}>
      <main className="report-page">
        <header className="report-titlebar">
          <div>
            <Link className="case-back-link" href={`/cases/${parsedCaseId.data}`}>
              <ArrowLeft size={14} aria-hidden="true" />
              <span>Back to case</span>
            </Link>
            <p className="section-label" style={{ marginTop: "0.95rem" }}>
              NyaayVaad legal research report
            </p>
            <h1>{report.title}</h1>
            <p>
              {report.caseTitle} · Version {report.version} · {report.createdAt.toLocaleDateString("en-IN")}
            </p>
          </div>
          <a className="primary-button" href={`/api/cases/${parsedCaseId.data}/report/${report.id}/pdf`}>
            <Download size={15} aria-hidden="true" />
            <span>Download PDF</span>
          </a>
        </header>

        {supersededVersion ? (
          <p className="report-superseded" role="status">
            This report has been superseded by version {supersededVersion.version}. It is retained for comparison and may not reflect the latest research.{" "}
            <Link href={`/cases/${parsedCaseId.data}/report?reportId=${supersededVersion.id}`}>
              Open the current report
            </Link>
            .
          </p>
        ) : null}

        {report.stale ? (
          <p className="report-stale" role="status">
            The case profile changed after this report was generated. Return to the case to refresh the research and generate an updated report. This version retains its original evidence.
          </p>
        ) : null}

        {view.versions.length > 1 ? (
          <nav className="report-versions" aria-label="Report versions">
            {view.versions.map((version) => (
              <Link
                key={version.id}
                className={version.id === report.id ? "active" : ""}
                href={`/cases/${parsedCaseId.data}/report?reportId=${version.id}`}
              >
                Version {version.version}
              </Link>
            ))}
          </nav>
        ) : null}

        <ReportLimitations report={report} corpusStats={view.corpusStats} />

        <ReportSourceSelectionRationale report={report} />

        <div className="report-layout">
          <aside className="report-outline" aria-label="Report outline">
            <p className="report-outline-title">Sections</p>
            <ul>
              {report.sections.map((section) => (
                <li key={section.key}>
                  <a href={`#section-${section.key}`}>{section.heading}</a>
                </li>
              ))}
              <li>
                <a href="#report-sources">Sources ({citations.sources.length})</a>
              </li>
            </ul>
          </aside>

          <article className="legal-report">
            {report.sections.map((section) => (
              <section key={section.key} id={`section-${section.key}`}>
                <h2>{section.heading}</h2>
                {section.blocks.map((block, index) => {
                  const numbers = [...new Set(block.claimIds.flatMap((claimId) => claimCitations[claimId] ?? []))];
                  const content = (
                    <>
                      {block.text}
                      {numbers.map((number) => (
                        <CitationLink key={number} number={number} />
                      ))}
                    </>
                  );
                  return block.kind === "BULLET" ? <ul key={index}><li>{content}</li></ul> : <p key={index}>{content}</p>;
                })}
              </section>
            ))}

            <section className="report-sources" id="report-sources">
              <h2>Sources</h2>
              {citations.sources.map((source) => (
                <details id={`source-${source.number}`} key={source.documentId}>
                  <summary>
                    [{source.number}] {source.display}
                  </summary>
                  {source.excerpts.map((excerpt, index) => (
                    <blockquote key={index}>{excerpt}</blockquote>
                  ))}
                  <a href={source.sourceUrl} target="_blank" rel="noreferrer">
                    <span>Open trusted source</span>
                    <ExternalLink size={13} aria-hidden="true" />
                  </a>
                </details>
              ))}
            </section>

            <aside className="report-disclaimer">{REPORT_DISCLAIMER}</aside>
          </article>
        </div>
      </main>
    </AppShell>
  );
}
