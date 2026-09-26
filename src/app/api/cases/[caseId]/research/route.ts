import { after } from "next/server";

import { requireUser } from "@/lib/auth/user";
import { dataResponse, errorResponse, parseCaseId } from "@/lib/http/response";
import { createServices } from "@/services/container";

interface RouteContext {
  params: Promise<{ caseId: string }>;
}

export async function GET(_request: Request, context: RouteContext) {
  try {
    const user = await requireUser();
    const caseId = parseCaseId((await context.params).caseId);
    const services = createServices();
    await services.caseService.getCase(user.id, caseId);
    return dataResponse(await services.researchJobService.getView(user.id, caseId));
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(_request: Request, context: RouteContext) {
  try {
    const user = await requireUser();
    const caseId = parseCaseId((await context.params).caseId);
    const services = createServices();
    let job = await services.researchJobService.start(user.id, caseId);
    if (
      job.status === "RUNNING" &&
      job.leaseExpiresAt &&
      job.leaseExpiresAt <= new Date()
    ) {
      job = await services.researchJobService.recover(user.id, caseId);
    }
    if (job.status === "PENDING") {
      after(() => services.legalResearchService.runJob(job.id).then(() => undefined));
    }
    return dataResponse(job, 202);
  } catch (error) {
    return errorResponse(error);
  }
}
