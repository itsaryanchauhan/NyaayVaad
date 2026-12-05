import type { ClaimVerificationProvider } from "@/ai/interfaces/claim-verification-provider";
import { AppError } from "@/domain/errors";
import type {
  ClaimVerificationInput,
  ClaimVerificationOutput,
  ClaimVerificationStatus,
  PreparedReportEvidence,
  ProfileField,
  StructuredLegalReport,
} from "@/domain/report";
import type { VerifiedReportClaim } from "@/repositories/contracts";

interface VerificationRequest {
  report: StructuredLegalReport;
  caseProfile: Record<ProfileField, string | null>;
  evidence: PreparedReportEvidence[];
}

export interface ReportVerificationPass {
  allSupported: boolean;
  results: VerifiedReportClaim[];
}

function normalizedQuoteText(value: string) {
  return value.replace(/\r\n?/g, "\n");
}

// A separate semantic model can overlook a small chronology addition. Keep named
// months in profile-only claims bounded by the cited profile fields as well.
function profileMonths(value: string, claim = false) {
  const names = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
  const pattern = "\\b(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\\b";
  const months = new Set([...value.matchAll(new RegExp(pattern, "gi"))]
    .filter(match => !claim || match[0].toLowerCase() !== "may" ||
      /^\s+\d/.test(value.slice(match.index! + match[0].length)) ||
      /\b(?:in|on|during|and|or|through|to)\s+$/i.test(value.slice(0, match.index)))
    .map(match => names.indexOf(match[0].slice(0, 3).toLowerCase())));
  for (const match of value.matchAll(/\b(?:19|20)\d{2}-(0?[1-9]|1[0-2])-\d{1,2}\b/g)) months.add(Number(match[1]) - 1);
  for (const match of value.matchAll(/\b(\d{1,2})[/-](\d{1,2})[/-](?:19|20)\d{2}\b/g)) {
    // Numeric dates can use either day/month or month/day order; semantic
    // verification still determines which reading is supported.
    for (const part of [match[1], match[2]]) if (Number(part) >= 1 && Number(part) <= 12) months.add(Number(part) - 1);
  }
  return months;
}

function profileFactMismatch(claim: string, sources: string[]) {
  const sourceText = sources.join("\n");
  const sourceNumbers = new Set(
    [...sourceText.matchAll(/\b\d[\d,]*(?:\.\d+)?\b/g)]
      .map(([value]) => value.replaceAll(",", "")),
  );
  const introducedNumbers = [...claim.matchAll(/\b\d[\d,]*(?:\.\d+)?\b/g)]
    .map(([value]) => value.replaceAll(",", ""))
    .filter((value) => !sourceNumbers.has(value));
  if (introducedNumbers.length > 0) {
    return "The factual claim introduces a date, year, amount, or other number absent from its cited case-profile fields. Preserve the user's reported details; do not import facts from a precedent.";
  }

  const currencyFamilies = (value: string) => new Set([
    /(?:₹|\b(?:rs\.?|inr|rupees?)\b)/i.test(value) ? "INR" : null,
    /(?:\$|\b(?:usd|dollars?)\b)/i.test(value) ? "USD" : null,
    /(?:€|\b(?:eur|euros?)\b)/i.test(value) ? "EUR" : null,
    /(?:£|\b(?:gbp|pounds?)\b)/i.test(value) ? "GBP" : null,
  ].filter((family): family is string => family !== null));
  const claimCurrencies = currencyFamilies(claim);
  const sourceCurrencies = currencyFamilies(sourceText);
  if ([...claimCurrencies].some((family) => !sourceCurrencies.has(family))) {
    return "The factual claim introduces a currency absent from its cited case-profile fields. Preserve the user's reported details; do not import facts from a precedent.";
  }

  const namedPartyPattern =
    /\b(?:Mr|Mrs|Ms|Mx|Dr)\.?\s+([A-Z][\p{L}'’-]*(?:\s+[A-Z][\p{L}'’-]*){0,3})|\b(?:employer|company|landlord|tenant|employee|plaintiff|defendant|petitioner|respondent|applicant|opponent)\s+(?:(?:named|called|is)\s+)?([A-Z][\p{L}'’-]*(?:\s+[A-Z][\p{L}'’-]*){0,3})/gu;
  for (const match of claim.matchAll(namedPartyPattern)) {
    const partyName = (match[1] ?? match[2])?.trim();
    if (!partyName) continue;
    const normalizedSources = sourceText.toLocaleLowerCase();
    if (!normalizedSources.includes(partyName.toLocaleLowerCase())) {
      return "The factual claim introduces a named person or party absent from its cited case-profile fields. Do not attribute a precedent's parties or procedural history to the user's case.";
    }
  }
  const proceduralEvents = /\b(?:filed|filing|lodged|instituted|appealed|appeal|petition|complaint|lawsuit|suit|proceeding|hearing|trial|judgment|decree|order|dismissed|allowed|rejected|granted|ordered|issued|served|received|convicted|acquitted|arrested|charged|summoned|evicted|eviction|bail|sentenced)\b/gi;
  const normalizedSources = sourceText.toLocaleLowerCase();
  if ([...claim.matchAll(proceduralEvents)].some(([event]) => !normalizedSources.includes(event.toLocaleLowerCase()))) {
    return "The factual claim introduces a court or procedural event absent from its cited case-profile fields. Do not attribute a precedent's procedural history or outcome to the user's case.";
  }
  return null;
}

function rejected(
  claimId: string,
  status: ClaimVerificationStatus,
  reason: string,
): VerifiedReportClaim {
  return { claimId, status, reason, supportingEvidenceIds: [] };
}

export class ClaimVerificationService {
  constructor(private readonly provider: ClaimVerificationProvider) {}

  async verify(input: VerificationRequest): Promise<ReportVerificationPass> {
    const evidenceById = new Map(input.evidence.map((item) => [item.evidenceId, item]));
    const results: VerifiedReportClaim[] = [];
    const pending: ClaimVerificationInput[] = [];
    const reportOutline = {
      claims: input.report.claims.map(({ id, basis, text }) => ({ id, basis, text })),
      sections: input.report.sections.map(({ key, blocks }) => ({ key, claimIds: blocks.flatMap(({ claimIds }) => claimIds) })),
    };

    for (const claim of input.report.claims) {
      const claimEvidence = claim.evidenceIds.map((id) => evidenceById.get(id));
      if (claimEvidence.some((item) => item === undefined)) {
        results.push(rejected(claim.id, "INVALID_REFERENCE", "The claim references evidence outside its generation context."));
        continue;
      }

      const profileSources = claim.profileFields.flatMap((field) => {
        const value = input.caseProfile[field];
        return value ? [{ field, value }] : [];
      });
      if (profileSources.length !== claim.profileFields.length) {
        results.push(rejected(claim.id, "INVALID_REFERENCE", "The claim references an unavailable case-profile field."));
        continue;
      }

      if (claim.basis === "CASE_PROFILE") {
        const sourceText = profileSources.map(source => source.value).join("\n");
        const factMismatch = profileFactMismatch(claim.text, profileSources.map(source => source.value));
        if (factMismatch) {
          results.push(rejected(claim.id, "UNSUPPORTED", factMismatch));
          continue;
        }
        const allowedMonths = profileMonths(sourceText);
        if ([...profileMonths(claim.text, true)].some(month => !allowedMonths.has(month))) {
          results.push(rejected(claim.id, "UNSUPPORTED", "The factual claim introduces a month absent from its cited case-profile fields. Preserve the user's chronology; do not import dates from a precedent."));
          continue;
        }
      }

      if (claim.quote) {
        const source = evidenceById.get(claim.quote.evidenceId);
        if (
          !source ||
          !normalizedQuoteText(source.content).includes(normalizedQuoteText(claim.quote.text))
        ) {
          results.push(rejected(claim.id, "UNSUPPORTED", "The quoted text is not an exact substring of the cited evidence."));
          continue;
        }
      }

      pending.push({
        claim,
        reportOutline,
        sectionKeys: input.report.sections
          .filter((section) => section.blocks.some((block) => block.claimIds.includes(claim.id)))
          .map(({ key }) => key),
        profileSources,
        evidence: claimEvidence.filter((item): item is PreparedReportEvidence => item !== undefined),
      });
    }

    let semanticResults: Array<ClaimVerificationOutput & { claimId: string }>;
    if (pending.length === 0) {
      semanticResults = [];
    } else if (this.provider.verifyBatch) {
      semanticResults = await this.provider.verifyBatch(pending);
    } else {
      semanticResults = [];
      for (const request of pending) {
        semanticResults.push({ ...await this.provider.verify(request), claimId: request.claim.id });
      }
    }
    const requestedIds = new Set(pending.map(({ claim }) => claim.id));
    if (semanticResults.length !== pending.length ||
        new Set(semanticResults.map(({ claimId }) => claimId)).size !== pending.length ||
        semanticResults.some(({ claimId }) => !requestedIds.has(claimId))) {
      throw new AppError("PROVIDER_MALFORMED_RESPONSE", "The verifier did not return exactly one decision per requested claim.", 502, true);
    }
    const semanticById = new Map(semanticResults.map((result) => [result.claimId, result]));
    for (const { claim } of pending) {
      const semantic = semanticById.get(claim.id)!;
      const allowedIds = new Set(claim.evidenceIds);
      if (semantic.supportingEvidenceIds.some((id) => !allowedIds.has(id))) {
        results.push(rejected(claim.id, "INVALID_REFERENCE", "The verifier returned an evidence id outside the claim context."));
        continue;
      }
      if (
        semantic.status === "SUPPORTED" &&
        claim.basis !== "CASE_PROFILE" &&
        semantic.supportingEvidenceIds.length === 0
      ) {
        results.push(rejected(claim.id, "INVALID_REFERENCE", "A supported legal claim must retain at least one supporting source."));
        continue;
      }
      results.push({
        claimId: claim.id,
        status: semantic.status,
        reason: semantic.reason,
        supportingEvidenceIds: semantic.supportingEvidenceIds,
      });
    }

    const order = new Map(input.report.claims.map(({ id }, index) => [id, index]));
    results.sort((left, right) => order.get(left.claimId)! - order.get(right.claimId)!);
    return {
      allSupported: results.length === input.report.claims.length && results.every(({ status }) => status === "SUPPORTED"),
      results,
    };
  }
}
