export interface ReportLogFields {
  reportJobId: string;
  reportAttemptId?: string;
  caseId?: string;
  reportVersion?: number;
  stage: string;
  provider?: string;
  model?: string;
  durationMs?: number;
  claimCount?: number;
  evidenceCount?: number;
  supportedClaimCount?: number;
  failedVerificationCount?: number;
  attemptNumber?: number;
  outcome?: string;
}

export interface ReportLogger {
  info(fields: ReportLogFields): void;
  error(fields: ReportLogFields): void;
}

export const reportLogger: ReportLogger = {
  info(fields) {
    console.info(JSON.stringify({ event: "legal_report", ...fields }));
  },
  error(fields) {
    console.error(JSON.stringify({ event: "legal_report", ...fields }));
  },
};
