import { onboardingSchema } from "@/domain/cases";
import { requireUser } from "@/lib/auth/user";
import { dataResponse, errorResponse, parseJson } from "@/lib/http/response";
import { createServices } from "@/services/container";

export async function POST(request: Request) {
  try {
    const user = await requireUser();
    const input = await parseJson(request, onboardingSchema);
    const profile = await createServices().profileRepository.completeOnboarding(
      user.id,
      input.name,
    );
    return dataResponse(profile);
  } catch (error) {
    return errorResponse(error);
  }
}
