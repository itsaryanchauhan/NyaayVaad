import { getPrisma } from "@/lib/db/prisma";
import type { ProfileRepository } from "@/repositories/contracts";

export class PrismaProfileRepository implements ProfileRepository {
  async findByUserId(userId: string) {
    return getPrisma().profile.findUnique({ where: { userId } });
  }

  async completeOnboarding(userId: string, name: string) {
    return getPrisma().profile.upsert({
      where: { userId },
      create: { userId, name, onboardingDone: true },
      update: { name, onboardingDone: true },
    });
  }
}
