import type {
  LegalDocumentVisibilityValue,
  LegalProceedingStatusValue,
} from "@/domain/research";

export interface LegalSearchResult {
  providerDocumentId: string;
  title: string;
  snippet: string;
  court: string | null;
  decisionDate: Date | null;
  citation: string | null;
  caseNumber: string | null;
  visibility: LegalDocumentVisibilityValue;
  proceedingStatus: LegalProceedingStatusValue;
  canonicalUrl: string;
}

export interface FetchedLegalDocument extends LegalSearchResult {
  rawContent: string;
  judges: string[];
  statutes: string[];
}

export interface LegalSearchProvider {
  readonly name: string;
  search(input: { query: string; limit: number }): Promise<LegalSearchResult[]>;
  fetchDocument(providerDocumentId: string): Promise<FetchedLegalDocument>;
}

