import { z } from "zod";

export const researchQuerySchema = z
  .object({
    query: z.string().trim().min(3).max(180),
    purpose: z.string().trim().min(3).max(240),
  })
  .strict();

export const researchPlanSchema = z
  .object({
    queries: z.array(researchQuerySchema).min(3).max(6),
    keywords: z.array(z.string().trim().min(2).max(80)).max(20),
    statutes: z.array(z.string().trim().min(2).max(160)).max(20),
  })
  .strict()
  .superRefine((plan, context) => {
    const normalized = plan.queries.map(({ query }) =>
      query.trim().replace(/\s+/g, " ").toLocaleLowerCase(),
    );
    if (new Set(normalized).size !== normalized.length) {
      context.addIssue({
        code: "custom",
        path: ["queries"],
        message: "Research queries must be distinct",
      });
    }
  });

export type ResearchPlan = z.infer<typeof researchPlanSchema>;

export type ResearchJobStatusValue = "PENDING" | "RUNNING" | "COMPLETED" | "FAILED";
export type ResearchAttemptStatusValue = "RUNNING" | "COMPLETED" | "FAILED";
export type LegalDocumentVisibilityValue = "PUBLIC" | "RESTRICTED" | "UNKNOWN";
export type LegalProceedingStatusValue = "DECIDED" | "ONGOING" | "UNKNOWN";
export type LegalSourceProviderValue = "INDIAN_KANOON";

export function isNormalRetrievalVisibility(
  visibility: LegalDocumentVisibilityValue,
) {
  return visibility === "PUBLIC";
}

export type ResearchCaseStatusValue =
  | "INTAKE"
  | "READY_FOR_RESEARCH"
  | "RESEARCHING"
  | "RESEARCH_COMPLETE"
  | "RESEARCH_FAILED"
  | "GENERATING_REPORT"
  | "REPORT_COMPLETE"
  | "REPORT_FAILED";

export function profileMaintainedStatus(
  current: ResearchCaseStatusValue,
  complete: boolean,
  confirmed = false,
  materialChange = false,
): ResearchCaseStatusValue {
  if (materialChange) return "INTAKE";
  if (current !== "INTAKE" && current !== "READY_FOR_RESEARCH") return current;
  return complete && confirmed ? "READY_FOR_RESEARCH" : "INTAKE";
}
