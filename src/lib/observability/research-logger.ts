export interface ResearchLogFields {
  researchJobId: string;
  caseId?: string;
  stage: string;
  provider?: string;
  durationMs?: number;
  documentCount?: number;
  retryCount?: number;
  outcome?: string;
}

export interface ResearchLogger {
  info(fields: ResearchLogFields): void;
  error(fields: ResearchLogFields): void;
}

export const researchLogger: ResearchLogger = {
  info(fields) {
    console.info(JSON.stringify({ event: "legal_research", ...fields }));
  },
  error(fields) {
    console.error(JSON.stringify({ event: "legal_research", ...fields }));
  },
};
