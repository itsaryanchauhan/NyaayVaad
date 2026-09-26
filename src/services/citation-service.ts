import type { LegalReportView, ReportCitationView } from "@/repositories/contracts";

export interface CitationSource {
  number: number;
  documentId: string;
  provider: string;
  providerDocumentId: string;
  title: string;
  court: string | null;
  date: Date | null;
  citation: string | null;
  sourceUrl: string;
  display: string;
  excerpts: string[];
}

export interface CitationPresentation {
  citationNumbersByClaim: Record<string, number[]>;
  sources: CitationSource[];
}

function displayCitation(citation: ReportCitationView) {
  return [
    citation.title,
    citation.court,
    citation.date?.toISOString().slice(0, 10),
    citation.citation,
    citation.provider === "INDIAN_KANOON" ? "Indian Kanoon" : citation.provider,
  ].filter(Boolean).join(", ");
}

export function buildCitationPresentation(report: LegalReportView): CitationPresentation {
  const claims = new Map(report.claims.map((claim) => [claim.providerClaimId, claim]));
  const sources: CitationSource[] = [];
  const sourceByDocument = new Map<string, CitationSource>();
  const citationNumbersByClaim: Record<string, number[]> = {};

  for (const section of report.sections) {
    for (const block of section.blocks) {
      for (const claimId of block.claimIds) {
        const claim = claims.get(claimId);
        if (!claim) continue;
        const claimNumbers = citationNumbersByClaim[claimId] ?? [];
        for (const citation of claim.citations) {
          let source = sourceByDocument.get(citation.documentId);
          if (!source) {
            source = {
              number: sources.length + 1,
              documentId: citation.documentId,
              provider: citation.provider,
              providerDocumentId: citation.providerDocumentId,
              title: citation.title,
              court: citation.court,
              date: citation.date,
              citation: citation.citation,
              sourceUrl: citation.sourceUrl,
              display: displayCitation(citation),
              excerpts: [],
            };
            sourceByDocument.set(citation.documentId, source);
            sources.push(source);
          }
          if (!source.excerpts.includes(citation.excerpt)) source.excerpts.push(citation.excerpt);
          if (!claimNumbers.includes(source.number)) claimNumbers.push(source.number);
        }
        citationNumbersByClaim[claimId] = claimNumbers;
      }
    }
  }

  return { citationNumbersByClaim, sources };
}
