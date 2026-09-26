import type { LegalReportView } from "@/repositories/contracts";

export interface ReportRenderer {
  renderPdf(report: LegalReportView): Promise<Uint8Array>;
}
