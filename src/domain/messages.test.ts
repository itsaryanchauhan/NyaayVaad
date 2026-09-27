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
    });
    expect(() => sendMessageSchema.parse({ content: "message" })).toThrow();
    expect(() => sendMessageSchema.parse({
      content: "x".repeat(8_001),
      clientRequestId: "11111111-1111-4111-8111-111111111111",
    })).toThrow();
  });

  it("accepts only a UUID retry message id", () => {
    expect(retryAssistantSchema.parse({
      messageId: "22222222-2222-4222-8222-222222222222",
    })).toEqual({ messageId: "22222222-2222-4222-8222-222222222222" });
    expect(() => retryAssistantSchema.parse({ messageId: "not-a-uuid" })).toThrow();
  });
});
