import { AppError } from "@/domain/errors";
import { requireUser } from "@/lib/auth/user";
import { dataResponse, errorResponse, parseCaseId } from "@/lib/http/response";
import { createServices } from "@/services/container";

interface RouteContext { params: Promise<{ caseId: string }> }

export async function GET(_request: Request, context: RouteContext) {
  try {
    const user = await requireUser();
    const caseId = parseCaseId((await context.params).caseId);
    return dataResponse(await createServices().caseDocumentService.listOwned(user.id, caseId));
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: Request, context: RouteContext) {
  try {
    const user = await requireUser();
    const caseId = parseCaseId((await context.params).caseId);
    const form = await request.formData();
    const values = form.getAll("file");
    if (values.length !== 1 || !(values[0] instanceof File)) {
      throw new AppError("INVALID_INPUT", "Exactly one document is required.", 400);
    }
    const file = values[0];
    const result = await createServices().caseDocumentService.uploadOwned(user.id, caseId, {
      name: file.name,
      type: file.type,
      bytes: new Uint8Array(await file.arrayBuffer()),
    });
    return dataResponse(result, 201);
  } catch (error) {
    return errorResponse(error);
  }
}
