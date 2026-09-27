import { sendMessageSchema } from "@/domain/messages";
import { requireUser } from "@/lib/auth/user";
import {
  dataResponse,
  chatDeliveryErrorResponse,
  errorResponse,
  parseCaseId,
  parseJson,
} from "@/lib/http/response";
import { createServices } from "@/services/container";

interface RouteContext {
  params: Promise<{ caseId: string }>;
}

export async function GET(_request: Request, context: RouteContext) {
  try {
    const user = await requireUser();
    const caseId = parseCaseId((await context.params).caseId);
    return dataResponse(await createServices().caseService.getMessages(user.id, caseId));
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: Request, context: RouteContext) {
  try {
    const user = await requireUser();
    const caseId = parseCaseId((await context.params).caseId);
    const input = await parseJson(request, sendMessageSchema);
    return dataResponse(
      await createServices().chatService.sendMessage(user.id, caseId, input),
      201,
    );
  } catch (error) {
    return chatDeliveryErrorResponse(error);
  }
}
