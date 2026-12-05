import { beforeEach, describe, expect, it, vi } from "vitest";

const { auth } = vi.hoisted(() => ({ auth: {
  resetPasswordForEmail: vi.fn(), resend: vi.fn(), getUser: vi.fn(),
  updateUser: vi.fn(), signOut: vi.fn(), signInWithPassword: vi.fn(), signUp: vi.fn(),
} }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth }) }));
vi.mock("next/headers", () => ({ headers: async () => new Headers({ origin: "https://demo.example" }) }));
vi.mock("next/navigation", () => ({ redirect: (url: string) => { throw new Error(`redirect:${url}`); } }));

import { requestPasswordResetAction, resendConfirmationAction, updatePasswordAction, loginAction, signupAction } from "./auth";

function form(values: Record<string, string>) {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
}

beforeEach(() => vi.resetAllMocks());

describe("account recovery", () => {
  it("requests a PKCE reset with a callback to the password form", async () => {
    auth.resetPasswordForEmail.mockResolvedValue({ error: null });
    const result = await requestPasswordResetAction({}, form({ email: "person@example.com" }));
    expect(auth.resetPasswordForEmail).toHaveBeenCalledWith("person@example.com", {
      redirectTo: "https://demo.example/auth/callback?next=/reset-password",
    });
    expect(result.message).toMatch(/if.*account/i);
  });

  it("rejects invalid addresses before requesting email", async () => {
    expect((await requestPasswordResetAction({}, form({ email: "wrong" }))).error).toBeTruthy();
    expect(auth.resetPasswordForEmail).not.toHaveBeenCalled();
  });

  it("explains provider email rate limits without leaking provider bodies", async () => {
    auth.resetPasswordForEmail.mockResolvedValue({ error: { code: "over_email_send_rate_limit", message: "secret provider details" } });
    const result = await requestPasswordResetAction({}, form({ email: "person@example.com" }));
    expect(result.error).toMatch(/wait/i);
    expect(result.error).not.toContain("secret");
  });

  it("resends signup confirmation through Supabase", async () => {
    auth.resend.mockResolvedValue({ error: null });
    await resendConfirmationAction({}, form({ email: "person@example.com" }));
    expect(auth.resend).toHaveBeenCalledWith({ type: "signup", email: "person@example.com", options: {
      emailRedirectTo: "https://demo.example/auth/callback?next=/onboarding",
    } });
  });

  it("does not update a password without a verified session", async () => {
    auth.getUser.mockResolvedValue({ data: { user: null }, error: null });
    const result = await updatePasswordAction({}, form({ password: "new-password", confirmPassword: "new-password" }));
    expect(result.error).toMatch(/link/i);
    expect(auth.updateUser).not.toHaveBeenCalled();
  });

  it("rejects mismatched passwords", async () => {
    const result = await updatePasswordAction({}, form({ password: "new-password", confirmPassword: "different" }));
    expect(result.error).toMatch(/match/i);
    expect(auth.updateUser).not.toHaveBeenCalled();
  });

  it("updates the authenticated password and signs out before returning to login", async () => {
    auth.getUser.mockResolvedValue({ data: { user: { id: "user" } }, error: null });
    auth.updateUser.mockResolvedValue({ error: null });
    auth.signOut.mockResolvedValue({ error: null });
    await expect(updatePasswordAction({}, form({ password: "new-password", confirmPassword: "new-password" }))).rejects.toThrow("redirect:/login?reset=success");
    expect(auth.updateUser).toHaveBeenCalledWith({ password: "new-password" });
    expect(auth.signOut).toHaveBeenCalled();
  });

  it("explains an unconfirmed login instead of calling the password incorrect", async () => {
    auth.signInWithPassword.mockResolvedValue({ error: { code: "email_not_confirmed" } });
    const result = await loginAction({}, form({ email: "person@example.com", password: "password" }));
    expect(result.error).toMatch(/confirm/i);
  });

  it.each([
    ["over_email_send_rate_limit", /wait/i],
    ["email_address_not_authorized", /contact the app owner/i],
  ])("explains signup delivery failures for %s", async (code, expected) => {
    auth.signUp.mockResolvedValue({ data: { session: null }, error: { code, message: "private provider details" } });
    const result = await signupAction({}, form({ email: "person@example.com", password: "password" }));
    expect(result.error).toMatch(expected);
    expect(result.error).not.toContain("private provider details");
  });

  it("does not claim that duplicate signup definitely sent an email", async () => {
    auth.signUp.mockResolvedValue({ data: { session: null }, error: null });
    const result = await signupAction({}, form({ email: "person@example.com", password: "password" }));
    expect(result.message).toMatch(/already.*account/i);
  });
});
