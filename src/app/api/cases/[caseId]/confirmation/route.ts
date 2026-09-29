import { confirmCaseProfileSchema } from "@/domain/intake-review";
import { requireUser } from "@/lib/auth/user";
import { dataResponse, errorResponse, parseCaseId, parseJson } from "@/lib/http/response";
import { createServices } from "@/services/container";

interface RouteContext {
  params: Promise<{ caseId: string }>;
}

export async function POST(request: Request, context: RouteContext) {
  try {
    const user = await requireUser();
    const caseId = parseCaseId((await context.params).caseId);
    const input = await parseJson(request, confirmCaseProfileSchema);
    return dataResponse(
      await createServices().caseConfirmationService.confirm(user.id, caseId, input),
    );
  } catch (error) {
    return errorResponse(error);
  }
}
