import type {
  LegalDocumentVisibilityValue,
  LegalProceedingStatusValue,
  LegalSourceProviderValue,
} from "@/domain/research";

export interface CanonicalDocumentMetadata {
  title: string;
  court: string | null;
  citation: string | null;
  caseNumber: string | null;
  decisionDate: Date | null;
  visibility: LegalDocumentVisibilityValue;
  proceedingStatus: LegalProceedingStatusValue;
}

export function canonicalIdentity(
  provider: LegalSourceProviderValue,
  providerDocumentId: string,
) {
  return `${provider}:${providerDocumentId}`;
}

export function mergeCanonicalMetadata(
  existing: CanonicalDocumentMetadata,
  incoming: CanonicalDocumentMetadata,
): CanonicalDocumentMetadata {
  const visibility =
    existing.visibility === "RESTRICTED" || incoming.visibility === "RESTRICTED"
      ? "RESTRICTED"
      : incoming.visibility === "PUBLIC"
        ? "PUBLIC"
        : existing.visibility;
  return {
    title: incoming.title.trim() || existing.title,
    court: incoming.court?.trim() || existing.court,
    citation: incoming.citation?.trim() || existing.citation,
    caseNumber: incoming.caseNumber?.trim() || existing.caseNumber,
    decisionDate: incoming.decisionDate ?? existing.decisionDate,
    visibility,
    proceedingStatus:
      incoming.proceedingStatus === "UNKNOWN"
        ? existing.proceedingStatus
        : incoming.proceedingStatus,
  };
}

