import { describe, expect, it } from "vitest";

import { retryAssistantSchema, sendMessageSchema } from "@/domain/messages";

describe("chat request schemas", () => {
  it("requires a bounded message and UUID client request id", () => {
    expect(sendMessageSchema.parse({
      content: "  My legal issue  ",
      clientRequestId: "11111111-1111-4111-8111-111111111111",
    })).toEqual({
      content: "My legal issue",
      clientRequestId: "11111111-1111-4111-8111-111111111111",
      attachmentIds: [],
    });
    expect(() => sendMessageSchema.parse({ content: "message" })).toThrow();
    expect(() => sendMessageSchema.parse({
      content: "x".repeat(8_001),
      clientRequestId: "11111111-1111-4111-8111-111111111111",
    })).toThrow();
  });

  it("accepts at most three unique owned-document references", () => {
    const ids = [
      "22222222-2222-4222-8222-222222222222",
      "33333333-3333-4333-8333-333333333333",
      "44444444-4444-4444-8444-444444444444",
    ];
    expect(sendMessageSchema.parse({
      content: "Review these clauses.",
      clientRequestId: "11111111-1111-4111-8111-111111111111",
      attachmentIds: ids,
    }).attachmentIds).toEqual(ids);
    expect(() => sendMessageSchema.parse({
      content: "Review these clauses.",
      clientRequestId: "11111111-1111-4111-8111-111111111111",
      attachmentIds: [ids[0], ids[0]],
    })).toThrow();
  });

  it("accepts only a UUID retry message id", () => {
    expect(retryAssistantSchema.parse({
      messageId: "22222222-2222-4222-8222-222222222222",
    })).toEqual({ messageId: "22222222-2222-4222-8222-222222222222" });
    expect(() => retryAssistantSchema.parse({ messageId: "not-a-uuid" })).toThrow();
  });
});
