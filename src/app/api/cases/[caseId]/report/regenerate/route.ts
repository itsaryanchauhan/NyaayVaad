import { after } from "next/server";

import { requireUser } from "@/lib/auth/user";
import { dataResponse, errorResponse, parseCaseId } from "@/lib/http/response";
import { createServices } from "@/services/container";

export async function POST(
  _request: Request,
  context: { params: Promise<{ caseId: string }> },
) {
  try {
    const user = await requireUser();
    const caseId = parseCaseId((await context.params).caseId);
    const services = createServices();
    const job = await services.reportJobService.regenerate(user.id, caseId);
    after(() => services.legalReportService.runJob(job.id).then(() => undefined));
    return dataResponse(job, 202);
  } catch (error) {
    return errorResponse(error);
  }
}
