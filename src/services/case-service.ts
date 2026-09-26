import { AppError } from "@/domain/errors";
import type { CaseRepository } from "@/repositories/contracts";

export class CaseService {
  constructor(private readonly cases: CaseRepository) {}

  listCases(userId: string) {
    return this.cases.listByUser(userId);
  }

  createCase(userId: string, title: string) {
    return this.cases.create(userId, title);
  }

  async getCase(userId: string, caseId: string) {
    const result = await this.cases.findOwnedById(userId, caseId);
    if (!result) throw this.notFound();
    return result;
  }

  async getProfile(userId: string, caseId: string) {
    const result = await this.cases.getProfileOwned(userId, caseId);
    if (!result) throw this.notFound();
    return result;
  }

  async getMessages(userId: string, caseId: string) {
    await this.getCase(userId, caseId);
    return this.cases.listMessagesOwned(userId, caseId);
  }

  private notFound() {
    return new AppError("NOT_FOUND", "Case not found.", 404);
  }
}
