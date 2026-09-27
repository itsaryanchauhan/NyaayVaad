import { AppError } from "@/domain/errors";
import { retryAssistantSchema } from "@/domain/messages";
import { requireUser } from "@/lib/auth/user";
import {
  chatDeliveryErrorResponse,
  dataResponse,
  parseCaseId,
} from "@/lib/http/response";
import { createServices } from "@/services/container";

interface RouteContext {
  params: Promise<{ caseId: string; messageId: string }>;
}

export async function POST(_request: Request, context: RouteContext) {
  try {
    const user = await requireUser();
    const params = await context.params;
    const caseId = parseCaseId(params.caseId);
    const parsedMessage = retryAssistantSchema.safeParse({ messageId: params.messageId });
    if (!parsedMessage.success) {
      throw new AppError("INVALID_INPUT", "The message ID is invalid.", 400);
    }
    return dataResponse(
      await createServices().chatService.retryAssistant(
        user.id,
        caseId,
        parsedMessage.data.messageId,
      ),
    );
  } catch (error) {
    return chatDeliveryErrorResponse(error);
  }
}
