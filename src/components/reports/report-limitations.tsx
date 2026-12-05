"use client";

import { AlertCircle, Info, Shield, BookOpen, Scale } from "lucide-react";
import type { LegalReportView } from "@/repositories/contracts";

interface SourceJurisdiction {
  court: string;
  count: number;
}

interface ReportLimitationsData {
  totalSources: number;
  uniqueJurisdictions: SourceJurisdiction[];
  statutesCited: number;
  totalClaims: number;
  supportedClaims: number;
  unsupportedClaims: number;
  evidenceChunks: number;
  corpusSize: number;
  coverageWarning: boolean;
  thinEvidenceWarning: boolean;
  noAuthorityWarning: boolean;
  jurisdictionWarning: boolean;
  stalenessWarning: boolean;
}

export function analyzeReportLimitations(
  report: LegalReportView,
  corpusStats: { totalDocuments: number; activeChunks: number } | null
): ReportLimitationsData {
  const jurisdictions = new Map<string, number>();
  let statutesCited = 0;
  let evidenceChunks = 0;
  let supportedClaims = 0;
  let unsupportedClaims = 0;

  for (const claim of report.claims) {
    if (claim.verificationStatus === "SUPPORTED") supportedClaims++;
    if (claim.verificationStatus === "UNSUPPORTED") unsupportedClaims++;

    for (const citation of claim.citations) {
      evidenceChunks++;
      if (citation.court) {
        jurisdictions.set(citation.court, (jurisdictions.get(citation.court) ?? 0) + 1);
      }
      if (!citation.court && citation.title?.startsWith("Section")) {
        statutesCited++;
      }
    }
  }

  const uniqueJurisdictions: SourceJurisdiction[] = Array.from(jurisdictions.entries())
    .map(([court, count]) => ({ court, count }))
    .sort((a, b) => b.count - a.count);

  const corpusSize = corpusStats?.totalDocuments ?? 0;
  const totalSources = new Set(report.claims.flatMap(c => c.citations.map(cit => cit.documentId))).size;
  const totalClaims = report.claims.length;

  // Warning heuristics
  const coverageWarning = corpusSize > 0 && corpusSize < 500;
  const thinEvidenceWarning = totalSources < 3 || evidenceChunks < 5;
  const noAuthorityWarning = unsupportedClaims > 0 || (supportedClaims === 0 && totalClaims > 0);
  const jurisdictionWarning = uniqueJurisdictions.length > 0 && 
    !uniqueJurisdictions.some(j => j.court.toLowerCase().includes("supreme court") || j.court.toLowerCase().includes("high court"));
  const stalenessWarning = report.stale;

  return {
    totalSources,
    uniqueJurisdictions,
    statutesCited,
    totalClaims,
    supportedClaims,
    unsupportedClaims,
    evidenceChunks,
    corpusSize,
    coverageWarning,
    thinEvidenceWarning,
    noAuthorityWarning,
    jurisdictionWarning,
    stalenessWarning,
  };
}

interface ReportLimitationsProps {
  report: LegalReportView;
  corpusStats?: { totalDocuments: number; activeChunks: number } | null;
  className?: string;
}

export function ReportLimitations({ report, corpusStats = null, className = "" }: ReportLimitationsProps) {
  const data = analyzeReportLimitations(report, corpusStats);

  if (!data.coverageWarning && !data.thinEvidenceWarning && !data.noAuthorityWarning && 
      !data.jurisdictionWarning && !data.stalenessWarning) {
    return null;
  }

  const warnings = [
    data.stalenessWarning && {
      icon: AlertCircle,
      title: "Report may be outdated",
      description: "The case profile was modified after this report was generated. The evidence and analysis reflect the profile at the time of generation.",
      severity: "high" as const,
    },
    data.coverageWarning && {
      icon: BookOpen,
      title: "Limited corpus coverage",
      description: `This report draws from a corpus of ${data.corpusSize.toLocaleString()} public Indian judgments. This is not comprehensive—relevant authorities may be missing, especially for niche topics or recent decisions.`,
      severity: "medium" as const,
    },
    data.thinEvidenceWarning && {
      icon: Scale,
      title: "Limited supporting evidence",
      description: `Only ${data.totalSources} distinct authorities and ${data.evidenceChunks} evidence passages were cited. Conclusions may not be well-supported. Consider additional research.`,
      severity: "high" as const,
    },
    data.noAuthorityWarning && {
      icon: AlertCircle,
      title: "Some claims lack supporting authority",
      description: `${data.unsupportedClaims} of ${data.totalClaims} claims could not be verified against cited sources. Unsupported claims are marked in the report.`,
      severity: "high" as const,
    },
    data.jurisdictionWarning && {
      icon: Info,
      title: "Jurisdictional coverage gap",
      description: `Cited authorities come from ${data.uniqueJurisdictions.length} court(s), none of which are the Supreme Court or a High Court. Lower court decisions are not binding precedent.`,
      severity: "medium" as const,
    },
  ].filter(Boolean) as Array<{
    icon: React.ComponentType<{ size?: number }>;
    title: string;
    description: string;
    severity: "high" | "medium";
  }>;

  if (warnings.length === 0) return null;

  return (
    <aside className={`report-limitations ${className}`} role="region" aria-label="Report limitations and warnings">
      <h3 className="limitations-title">
        <span className="limitations-icon" aria-hidden="true"><Shield size={18} /></span>
        Important Limitations
      </h3>
      <ul className="limitations-list">
        {warnings.map((warning, index) => {
          const Icon = warning.icon;
          return (
            <li key={index} className={`limitation-item limitation-${warning.severity}`}>
              <span className="limitation-icon" aria-hidden="true"><Icon size={16} /></span>
              <div className="limitation-content">
                <strong>{warning.title}</strong>
                <p>{warning.description}</p>
              </div>
              <span className={`limitation-badge ${warning.severity}`}>
                {warning.severity === "high" ? "Important" : "Note"}
              </span>
            </li>
          );
        })}
      </ul>
      
      <details className="corpus-info">
        <summary>Corpus & Source Details</summary>
        <div className="corpus-info-grid">
          <div className="corpus-info-item">
            <span className="corpus-info-label">Total Sources Cited</span>
            <span className="corpus-info-value">{data.totalSources}</span>
          </div>
          <div className="corpus-info-item">
            <span className="corpus-info-label">Evidence Passages</span>
            <span className="corpus-info-value">{data.evidenceChunks}</span>
          </div>
          <div className="corpus-info-item">
            <span className="corpus-info-label">Statutory Provisions</span>
            <span className="corpus-info-value">{data.statutesCited}</span>
          </div>
          <div className="corpus-info-item">
            <span className="corpus-info-label">Corpus Size</span>
            <span className="corpus-info-value">{data.corpusSize > 0 ? data.corpusSize.toLocaleString() : "Unknown"} documents</span>
          </div>
          <div className="corpus-info-item">
            <span className="corpus-info-label">Jurisdictions Cited</span>
            <span className="corpus-info-value">
              {data.uniqueJurisdictions.length > 0 
                ? data.uniqueJurisdictions.map(j => `${j.court} (${j.count})`).join(", ")
                : "None"}
            </span>
          </div>
          <div className="corpus-info-item">
            <span className="corpus-info-label">Claim Support Rate</span>
            <span className="corpus-info-value">
              {data.totalClaims > 0 
                ? `${Math.round((data.supportedClaims / data.totalClaims) * 100)}% (${data.supportedClaims}/${data.totalClaims})`
                : "N/A"}
            </span>
          </div>
        </div>
      </details>

      <p className="limitations-disclaimer">
        <strong>This report does not constitute legal advice.</strong> 
        It is AI-assisted legal information based on retrieved public materials. 
        Laws and procedure may require professional interpretation; 
        verify important decisions with a qualified legal professional. 
        Retrieval does not establish that cited judgments remain good law or are binding in your jurisdiction.
      </p>
    </aside>
  );
}

export function ReportSourceSelectionRationale({ report }: { report: LegalReportView }) {
  const sourceCount = new Set(report.claims.flatMap(c => c.citations.map(cit => cit.documentId))).size;
  const claimCount = report.claims.length;
  const supportedCount = report.claims.filter(c => c.verificationStatus === "SUPPORTED").length;

  return (
    <details className="selection-rationale">
      <summary>Why these sources were selected</summary>
      <p>
        This report cites <strong>{sourceCount}</strong> distinct legal authorities across <strong>{claimCount}</strong> claims,
        of which <strong>{supportedCount}</strong> were independently verified as supported by the cited evidence.
      </p>
      <p>
        Sources were selected through semantic similarity search over a preloaded corpus of public Indian judgments,
        followed by diversity filtering to avoid over-representation of any single judgment,
        and a maximum of 2 passages per document. Statutory provisions were searched separately.
      </p>
      <p>
        <strong>No authority was selected or excluded based on its outcome or favorability.</strong> 
        Selection is based solely on relevance to the legal issues identified in your case profile.
        The report may not include all relevant authorities—particularly recent decisions, 
        Supreme Court/High Court judgments not in the corpus, or authorities on niche topics.
      </p>
    </details>
  );
}