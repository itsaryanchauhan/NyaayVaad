import { describe, expect, it, vi } from "vitest";

import type { MessageRecord } from "@/repositories/contracts";
import { PrismaCaseRepository } from "@/repositories/prisma/case-repository";

const now = new Date("2026-09-26T00:00:00.000Z");
const userId = "10000000-0000-4000-8000-000000000001";
const caseId = "10000000-0000-4000-8000-000000000002";
const otherCaseId = "10000000-0000-4000-8000-000000000003";
const userMessageId = "10000000-0000-4000-8000-000000000004";

function message(overrides: Partial<MessageRecord> = {}): MessageRecord {
  return {
    id: userMessageId,
    caseId,
    role: "USER",
    content: "I was dismissed without notice.",
    provider: null,
    model: null,
    clientRequestId: "20000000-0000-4000-8000-000000000001",
    inReplyToMessageId: null,
    createdAt: now,
    ...overrides,
  };
}

function uniqueError() {
  return Object.assign(new Error("unique"), { code: "P2002" });
}

function harness(options: {
  transactionFind?: MessageRecord | null;
  rootFind?: MessageRecord | null;
  listed?: MessageRecord[];
} = {}) {
  const caseFindFirst = vi.fn(async ({ where }: { where: { id: string } }) => ({ id: where.id }));
  const transactionFindFirst = vi.fn(async () => options.transactionFind ?? null);
  const create = vi.fn(async ({ data }: { data: Record<string, unknown> }) => message({
    id: crypto.randomUUID(),
    caseId: data.caseId as string,
    role: data.role as "USER" | "ASSISTANT",
    content: data.content as string,
    provider: (data.provider as string | undefined) ?? null,
    model: (data.model as string | undefined) ?? null,
    clientRequestId: (data.clientRequestId as string | undefined) ?? null,
    inReplyToMessageId: (data.inReplyToMessageId as string | undefined) ?? null,
  }));
  const rootFindFirst = vi.fn(async () => options.rootFind ?? null);
  const findMany = vi.fn(async () => options.listed ?? []);
  const transaction = {
    case: { findFirst: caseFindFirst },
    message: { findFirst: transactionFindFirst, create },
  };
  const prisma = {
    $transaction: (operation: (client: typeof transaction) => Promise<unknown>) => operation(transaction),
    message: { findFirst: rootFindFirst, findMany },
  };
  return {
    repository: new PrismaCaseRepository(prisma as never),
    caseFindFirst,
    transactionFindFirst,
    rootFindFirst,
    create,
    findMany,
  };
}

describe("PrismaCaseRepository chat delivery", () => {
  it("returns the existing user message when a concurrent request reuses a case request id", async () => {
    const existing = message();
    const fixture = harness({ rootFind: existing });
    fixture.create.mockRejectedValueOnce(uniqueError());

    await expect(fixture.repository.saveUserMessageOwned(userId, caseId, {
      content: existing.content,
      clientRequestId: existing.clientRequestId!,
    })).resolves.toEqual({ message: { ...existing, attachments: [] }, created: false });

    expect(fixture.rootFindFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ caseId, clientRequestId: existing.clientRequestId }),
    }));
  });

  it("allows the same client request id in a different owned case", async () => {
    const fixture = harness();
    const clientRequestId = "20000000-0000-4000-8000-000000000001";

    await fixture.repository.saveUserMessageOwned(userId, caseId, {
      content: "First case",
      clientRequestId,
    });
    await fixture.repository.saveUserMessageOwned(userId, otherCaseId, {
      content: "Second case",
      clientRequestId,
    });

    expect(fixture.create).toHaveBeenNthCalledWith(1, expect.objectContaining({
      data: expect.objectContaining({ caseId, clientRequestId }),
    }));
    expect(fixture.create).toHaveBeenNthCalledWith(2, expect.objectContaining({
      data: expect.objectContaining({ caseId: otherCaseId, clientRequestId }),
    }));
  });

  it("requires an owned user message before saving an assistant reply", async () => {
    const fixture = harness({ transactionFind: null });

    await expect(fixture.repository.saveAssistantReplyOwned(userId, caseId, {
      inReplyToMessageId: userMessageId,
      content: "When did this happen?",
      provider: "groq",
      model: "model",
    })).rejects.toThrow("OWNED_USER_MESSAGE_NOT_FOUND");
    expect(fixture.create).not.toHaveBeenCalled();
  });

  it("returns the existing assistant reply after a concurrent uniqueness conflict", async () => {
    const userMessage = message();
    const reply = message({
      id: "10000000-0000-4000-8000-000000000005",
      role: "ASSISTANT",
      content: "When did this happen?",
      provider: "groq",
      model: "model",
      clientRequestId: null,
      inReplyToMessageId: userMessage.id,
    });
    const fixture = harness({ transactionFind: userMessage, rootFind: reply });
    fixture.transactionFindFirst
      .mockResolvedValueOnce(userMessage)
      .mockResolvedValueOnce(null);
    fixture.create.mockRejectedValueOnce(uniqueError());

    await expect(fixture.repository.saveAssistantReplyOwned(userId, caseId, {
      inReplyToMessageId: userMessage.id,
      content: reply.content,
      provider: "groq",
      model: "model",
    })).resolves.toEqual({ message: reply, created: false });
  });

  it("returns null for a retry target outside the authenticated user's case", async () => {
    const fixture = harness({ rootFind: null });

    await expect(
      fixture.repository.findRetryableUserMessageOwned("other-user", caseId, userMessageId),
    ).resolves.toBeNull();
    expect(fixture.rootFindFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({
        id: userMessageId,
        caseId,
        role: "USER",
        case: { userId: "other-user" },
      }),
    }));
  });

  it("continues listing historical messages whose delivery fields are null", async () => {
    const historical = message({ clientRequestId: null, inReplyToMessageId: null });
    const fixture = harness({ listed: [historical] });

    await expect(fixture.repository.listMessagesOwned(userId, caseId)).resolves.toEqual([
      { ...historical, attachments: [] },
    ]);
    expect(fixture.findMany).toHaveBeenCalledWith(expect.objectContaining({
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    }));
  });
});
