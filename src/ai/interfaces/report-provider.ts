import type {
  ReportGenerationInput,
  ReportGenerationOutput,
} from "@/domain/report";

export interface ReportProvider {
  readonly provider: string;
  readonly model: string;
  generateReport(input: ReportGenerationInput): Promise<ReportGenerationOutput>;
}
