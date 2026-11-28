import { hashIntakeProfile } from "@/domain/intake-review";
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
    const record = await createServices().caseService.getCase(user.id, caseId);
    return dataResponse({ ...record, profileHash: record.profile ? hashIntakeProfile(record.profile) : null });
  } catch (error) {
    return errorResponse(error);
  }
}
