import { beforeEach, expect, it, vi } from "vitest";

const { exchange } = vi.hoisted(() => ({ exchange: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ auth: { exchangeCodeForSession: exchange } }),
}));

import { GET } from "./route";

beforeEach(() => vi.resetAllMocks());

it("returns a valid recovery session to the new-password page", async () => {
  exchange.mockResolvedValue({ error: null });
  const response = await GET(new Request("https://demo.example/auth/callback?code=test&next=/reset-password"));
  expect(response.headers.get("location")).toBe("https://demo.example/reset-password");
});

it("returns failed recovery to a retryable reset request", async () => {
  exchange.mockResolvedValue({ error: new Error("expired") });
  const response = await GET(new Request("https://demo.example/auth/callback?code=test&next=/reset-password"));
  expect(response.headers.get("location")).toBe("https://demo.example/forgot-password?error=expired");
});

it("does not redirect a successful callback to a different origin", async () => {
  exchange.mockResolvedValue({ error: null });
  const response = await GET(new Request("https://demo.example/auth/callback?code=test&next=//attacker.example"));
  expect(response.headers.get("location")).toBe("https://demo.example/onboarding");
});
