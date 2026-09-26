import { describe, expect, it } from "vitest";

import { AppError } from "@/domain/errors";
import { errorResponse } from "@/lib/http/response";

describe("errorResponse", () => {
  it("serializes a typed rate limit without stack details", async () => {
    const response = errorResponse(
      new AppError("PROVIDER_RATE_LIMITED", "Retry shortly.", 429, true),
    );

    expect(response.status).toBe(429);
    expect(await response.json()).toEqual({
      error: {
        code: "PROVIDER_RATE_LIMITED",
        message: "Retry shortly.",
        retryable: true,
      },
    });
  });

  it("does not expose unexpected database errors", async () => {
    const response = errorResponse(new Error("postgres password secret"));

    expect(response.status).toBe(500);
    expect(JSON.stringify(await response.json())).not.toContain("password");
  });
});
