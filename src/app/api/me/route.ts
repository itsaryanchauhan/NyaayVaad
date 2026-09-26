import { requireUser } from "@/lib/auth/user";
import { dataResponse, errorResponse } from "@/lib/http/response";
import { createServices } from "@/services/container";

export async function GET() {
  try {
    const user = await requireUser();
    const profile = await createServices().profileRepository.findByUserId(user.id);
    return dataResponse({ user: { id: user.id, email: user.email }, profile });
  } catch (error) {
    return errorResponse(error);
  }
}
