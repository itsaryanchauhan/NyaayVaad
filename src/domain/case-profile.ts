import { z } from "zod";

const extractedFieldSchema = z
  .object({
    value: z.string().trim().min(1).max(4_000).nullable(),
    confidence: z.number().min(0).max(1),
  })
  .strict();

export const caseProfileExtractionSchema = z
  .object({
    issue: extractedFieldSchema,
    jurisdiction: extractedFieldSchema,
    facts: extractedFieldSchema,
    desiredOutcome: extractedFieldSchema,
    completeness: z.number().min(0).max(1),
  })
  .strict();

export type CaseProfileExtraction = z.infer<typeof caseProfileExtractionSchema>;

export const profileCompletenessSchema = z.object({
  completeness: z.number().min(0).max(1),
}).strict();

export interface CaseProfileState {
  issue: string | null;
  issueConfidence: number;
  jurisdiction: string | null;
  jurisdictionConfidence: number;
  facts: string | null;
  factsConfidence: number;
  desiredOutcome: string | null;
  desiredOutcomeConfidence: number;
  completenessScore: number;
}

type FieldName = "issue" | "jurisdiction" | "facts" | "desiredOutcome";
type ConfidenceName = `${FieldName}Confidence`;

const fields: Array<{ value: FieldName; confidence: ConfidenceName }> = [
  { value: "issue", confidence: "issueConfidence" },
  { value: "jurisdiction", confidence: "jurisdictionConfidence" },
  { value: "facts", confidence: "factsConfidence" },
  { value: "desiredOutcome", confidence: "desiredOutcomeConfidence" },
];

export function mergeCaseProfile(
  existing: CaseProfileState,
  candidate: CaseProfileExtraction,
  contradictionConfidenceFloor: number,
): CaseProfileState {
  const merged: CaseProfileState = { ...existing };
  let rejectedDetails = false;

  for (const field of fields) {
    const next = candidate[field.value];
    const previousValue = existing[field.value];
    const previousConfidence = existing[field.confidence];

    if (next.value === null) continue;

    const isSameValue =
      previousValue !== null &&
      previousValue.trim().toLocaleLowerCase() === next.value.trim().toLocaleLowerCase();
    const mayReplace =
      previousValue === null ||
      isSameValue ||
      (next.confidence >= contradictionConfidenceFloor &&
        next.confidence >= previousConfidence);

    if (!mayReplace) {
      rejectedDetails = true;
      continue;
    }

    merged[field.value] = next.value.trim();
    merged[field.confidence] = isSameValue
      ? Math.max(previousConfidence, next.confidence)
      : next.confidence;
  }

  // Extraction certainty and field coverage do not establish substantive intake readiness.
  merged.completenessScore = Math.min(
    calculateCompleteness(merged),
    candidate.completeness,
    rejectedDetails ? existing.completenessScore : 1,
  );
  return merged;
}

export function calculateCompleteness(profile: CaseProfileState): number {
  const presentFields = fields.filter(({ value }) => Boolean(profile[value]?.trim()));
  if (presentFields.length === 0) return 0;

  const weightedConfidence =
    (profile.issue ? profile.issueConfidence : 0) * 0.3 +
    (profile.jurisdiction ? profile.jurisdictionConfidence : 0) * 0.2 +
    (profile.facts ? profile.factsConfidence : 0) * 0.3 +
    (profile.desiredOutcome ? profile.desiredOutcomeConfidence : 0) * 0.2;
  const presenceCap = presentFields.length / fields.length;

  return Math.round(Math.min(weightedConfidence, presenceCap) * 1_000) / 1_000;
}
