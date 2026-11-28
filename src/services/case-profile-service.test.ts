import { describe, expect, it } from "vitest";

import type { StructuredInput, StructuredProvider } from "@/ai/interfaces/structured-provider";
import type { CaseProfileRecord, CaseRepository } from "@/repositories/contracts";
import { CaseProfileService } from "@/services/case-profile-service";

const profile: CaseProfileRecord = {
  id: "11111111-1111-4111-8111-111111111111",
  caseId: "22222222-2222-4222-8222-222222222222",
  issue: "Wrongful termination",
  issueConfidence: 0.9,
  jurisdiction: null,
  jurisdictionConfidence: 0,
  facts: "The user says they were dismissed without notice.",
  factsConfidence: 0.85,
  desiredOutcome: "Compensation",
  desiredOutcomeConfidence: 0.8,
  completenessScore: 0.7,
  confirmedAt: null,
  confirmedHash: null,
  createdAt: new Date(),
  updatedAt: new Date(),
};

describe("CaseProfileService", () => {
  it("reassesses the actual merged facts when an unrelated paraphrase is rejected", async () => {
    let calls = 0;
    const detailedFacts = "The employee worked January to March for Rs 25,000 monthly; Rs 75,000 is unpaid. Payroll acknowledged the arrears. Payslips and emails are available.";
    const repository = {
      findOwnedById: async () => ({ ...profile, status: "INTAKE", profile: { ...profile, issueConfidence: 1, completenessScore: .3 } }),
      updateProfileAndStatusOwned: async (_u: string, _c: string, next: CaseProfileRecord) => next,
    } as unknown as CaseRepository;
    const provider: StructuredProvider = {
      generateStructured: async <T,>(input: StructuredInput<T>) => {
        calls++;
        if (calls === 2) {
          const data = JSON.parse(input.prompt);
          expect(data.profile.issue).toBe("Wrongful termination");
          expect(data.profile.facts).toBe(detailedFacts);
          return { completeness: .9 } as T;
        }
        return {
          issue: { value: "Employment dispute", confidence: .98 },
          jurisdiction: { value: "Delhi", confidence: 1 },
          facts: { value: detailedFacts, confidence: 1 },
          desiredOutcome: { value: null, confidence: 0 }, completeness: .9,
        } as T;
      },
    };
    const updated = await new CaseProfileService(repository, provider, .8, .55).updateFromUserTurn("user", profile.caseId, { user: "More facts", documents: [] });
    expect(calls).toBe(2);
    expect(updated.completenessScore).toBeGreaterThanOrEqual(.8);
    expect(updated.issue).toBe("Wrongful termination");
  });
  it("uses only the user turn and labeled document text as factual input", async () => {
    let promptText = "";
    const repository = {
      findOwnedById: async () => ({ ...profile, id: profile.caseId, userId: "user", title: "Case", status: "INTAKE", profile }),
      updateProfileAndStatusOwned: async () => profile,
    } as unknown as CaseRepository;
    const provider: StructuredProvider = {
      generateStructured: async <T,>(input: StructuredInput<T>) => {
        promptText = input.prompt;
        return {
          issue: { value: null, confidence: 0 }, jurisdiction: { value: null, confidence: 0 },
          facts: { value: null, confidence: 0 }, desiredOutcome: { value: null, confidence: 0 },
          completeness: 0.7,
        } as T;
      },
    };
    await new CaseProfileService(repository, provider, 0.8, 0.55).updateFromUserTurn(
      "user", profile.caseId,
      { user: "The lease says fixed rent.", documents: [{ name: "lease.txt", text: "Rent fixed for 3 years." }] },
    );
    expect(promptText).toContain("The lease says fixed rent.");
    expect(promptText).toContain("lease.txt");
    expect(promptText).not.toContain("assistant");
  });

  it("fills missing state but keeps an unconfirmed complete profile in intake", async () => {
    const statuses: string[] = [];
    const repository = {
      findOwnedById: async () => ({
        id: profile.caseId,
        userId: "user",
        title: "Employment dispute",
        status: "INTAKE",
        createdAt: new Date(),
        updatedAt: new Date(),
        profile,
      }),
      updateProfileAndStatusOwned: async (
        _userId: string,
        _caseId: string,
        next: CaseProfileRecord,
        status: string,
      ) => {
        statuses.push(status);
        return { ...profile, ...next };
      },
    } as unknown as CaseRepository;
    const provider: StructuredProvider = {
      generateStructured: async <T,>() =>
        ({
          issue: { value: null, confidence: 0 },
          jurisdiction: { value: "Delhi", confidence: 0.96 },
          facts: { value: null, confidence: 0 },
          desiredOutcome: { value: null, confidence: 0 },
          completeness: 0.9,
        }) as T,
    };
    const service = new CaseProfileService(repository, provider, 0.8, 0.55);

    const updated = await service.updateFromExchange("user", profile.caseId, {
      user: "This happened in Delhi.",
      assistant: "Thank you, that helps locate the matter.",
    });

    expect(updated.jurisdiction).toBe("Delhi");
    expect(updated.completenessScore).toBeGreaterThanOrEqual(0.8);
    expect(statuses).toEqual(["INTAKE"]);
  });

  it("does not persist anything when structured extraction fails", async () => {
    let updates = 0;
    const repository = {
      findOwnedById: async () => ({
        id: profile.caseId,
        userId: "user",
        title: "Employment dispute",
        status: "INTAKE",
        createdAt: new Date(),
        updatedAt: new Date(),
        profile,
      }),
      updateProfileAndStatusOwned: async () => {
        updates += 1;
        return profile;
      },
    } as unknown as CaseRepository;
    const provider: StructuredProvider = {
      generateStructured: async () => {
        throw new Error("invalid model output");
      },
    };
    const service = new CaseProfileService(repository, provider, 0.8, 0.55);

    await expect(
      service.updateFromExchange("user", profile.caseId, {
        user: "New details",
        assistant: "Thanks",
      }),
    ).rejects.toThrow();
    expect(updates).toBe(0);
  });

  it("reopens intake when later chat adds material facts after completed research", async () => {
    const statuses: string[] = [];
    const repository = {
      findOwnedById: async () => ({
        id: profile.caseId,
        userId: "user",
        title: "Employment dispute",
        status: "RESEARCH_COMPLETE",
        createdAt: new Date(),
        updatedAt: new Date(),
        profile,
      }),
      getProfileOwned: async () => profile,
      updateProfileAndStatusOwned: async (
        _userId: string,
        _caseId: string,
        next: CaseProfileRecord,
        status: string,
      ) => {
        statuses.push(status);
        return { ...profile, ...next };
      },
    } as unknown as CaseRepository;
    const provider: StructuredProvider = {
      generateStructured: async <T,>() =>
        ({
          issue: { value: null, confidence: 0 },
          jurisdiction: { value: "Delhi", confidence: 0.96 },
          facts: { value: null, confidence: 0 },
          desiredOutcome: { value: null, confidence: 0 },
          completeness: 0.9,
        }) as T,
    };

    await new CaseProfileService(repository, provider, 0.8, 0.55).updateFromExchange(
      "user",
      profile.caseId,
      { user: "One more detail", assistant: "Noted" },
    );

    expect(statuses).toEqual(["INTAKE"]);
  });
});
