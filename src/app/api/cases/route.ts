import { createCaseSchema } from "@/domain/cases";
import { requireUser } from "@/lib/auth/user";
import { dataResponse, errorResponse, parseJson } from "@/lib/http/response";
import { createServices } from "@/services/container";

export async function GET() {
  try {
    const user = await requireUser();
    return dataResponse(await createServices().caseService.listCases(user.id));
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireUser();
    const input = await parseJson(request, createCaseSchema);
    const created = await createServices().caseService.createCase(user.id, input.title);
    return dataResponse(created, 201);
  } catch (error) {
    return errorResponse(error);
  }
}
