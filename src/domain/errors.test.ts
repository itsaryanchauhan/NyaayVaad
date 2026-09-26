import { describe, expect, it } from "vitest";

import { AppError, toSafeError } from "@/domain/errors";

describe("toSafeError", () => {
  it("preserves stable public details for domain errors", () => {
    expect(
      toSafeError(new AppError("PROVIDER_RATE_LIMITED", "Please retry shortly", 429, true)),
    ).toEqual({
      code: "PROVIDER_RATE_LIMITED",
      message: "Please retry shortly",
      retryable: true,
      status: 429,
    });
  });

  it("hides unexpected error internals", () => {
    expect(toSafeError(new Error("database password was rejected"))).toEqual({
      code: "INTERNAL_ERROR",
      message: "Something went wrong. Please try again.",
      retryable: true,
      status: 500,
    });
  });
});
