import { requireUser } from "@/lib/auth/user";
import { errorResponse, parseCaseId, parseReportId } from "@/lib/http/response";
import { createServices } from "@/services/container";

export const runtime = "nodejs";

export async function GET(
  _request: Request,
  context: { params: Promise<{ caseId: string; reportId: string }> },
) {
  try {
    const user = await requireUser();
    const params = await context.params;
    const caseId = parseCaseId(params.caseId);
    const reportId = parseReportId(params.reportId);
    const services = createServices();
    const report = await services.reportJobService.getReport(user.id, caseId, reportId);
    const pdf = await services.reportRenderer.renderPdf(report);
    return new Response(Buffer.from(pdf), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="nyaayvaad-report-v${report.version}.pdf"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    return errorResponse(error);
  }
}
