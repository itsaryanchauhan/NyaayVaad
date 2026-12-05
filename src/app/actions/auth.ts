"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";

import { createClient } from "@/lib/supabase/server";

export interface AuthActionState {
  error?: string;
  message?: string;
}

function emailError(error: { code?: string }): AuthActionState {
  if (error.code === "over_email_send_rate_limit" || error.code === "over_request_rate_limit") {
    return { error: "Too many email requests. Please wait before trying again." };
  }
  if (error.code === "email_address_not_authorized" || error.code === "email_address_invalid") {
    return { error: "Email delivery is not configured for this address. Please contact the app owner." };
  }
  return { error: "Unable to send the email right now. Please try again later." };
}

async function callbackUrl(next: "/reset-password" | "/onboarding") {
  const origin = (await headers()).get("origin") ?? "http://localhost:3000";
  return `${origin}/auth/callback?next=${next}`;
}

export async function requestPasswordResetAction(
  _previous: AuthActionState,
  formData: FormData,
): Promise<AuthActionState> {
  const email = z.email().safeParse(String(formData.get("email") ?? "").trim());
  if (!email.success) return { error: "Enter a valid email address." };
  const supabase = await createClient();
  const { error } = await supabase.auth.resetPasswordForEmail(email.data, {
    redirectTo: await callbackUrl("/reset-password"),
  });
  if (error) return emailError(error);
  return { message: "If an account exists for this email, a reset link has been requested. Check your inbox and spam folder. Open the link in this browser." };
}

export async function resendConfirmationAction(
  _previous: AuthActionState,
  formData: FormData,
): Promise<AuthActionState> {
  const email = z.email().safeParse(String(formData.get("email") ?? "").trim());
  if (!email.success) return { error: "Enter a valid email address." };
  const supabase = await createClient();
  const { error } = await supabase.auth.resend({
    type: "signup",
    email: email.data,
    options: { emailRedirectTo: await callbackUrl("/onboarding") },
  });
  if (error) return emailError(error);
  return { message: "If this account needs confirmation, a confirmation email has been requested. Check your inbox and spam folder. Already confirmed? Sign in or reset your password." };
}

export async function updatePasswordAction(
  _previous: AuthActionState,
  formData: FormData,
): Promise<AuthActionState> {
  const password = String(formData.get("password") ?? "");
  if (password.length < 8) return { error: "Use a password with at least 8 characters." };
  if (password !== String(formData.get("confirmPassword") ?? "")) {
    return { error: "The passwords do not match." };
  }
  const supabase = await createClient();
  const { data, error: sessionError } = await supabase.auth.getUser();
  if (sessionError || !data.user) {
    return { error: "Your reset link is invalid or expired. Request a new link." };
  }
  const { error } = await supabase.auth.updateUser({ password });
  if (error) return { error: "Unable to update your password. Try a different password or request a new reset link." };
  await supabase.auth.signOut();
  redirect("/login?reset=success");
}

export async function loginAction(
  _previous: AuthActionState,
  formData: FormData,
): Promise<AuthActionState> {
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  if (!email || !password) return { error: "Enter your email and password." };

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error?.code === "email_not_confirmed") {
    return { error: "Confirm your email before signing in. You can request another confirmation email below." };
  }
  if (error) return { error: "Email or password is incorrect. If you already have an account, try resetting your password." };
  redirect("/dashboard");
}

export async function signupAction(
  _previous: AuthActionState,
  formData: FormData,
): Promise<AuthActionState> {
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  if (!email || password.length < 8) {
    return { error: "Use a valid email and a password with at least 8 characters." };
  }

  const requestHeaders = await headers();
  const origin = requestHeaders.get("origin") ?? "http://localhost:3000";
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: { emailRedirectTo: `${origin}/auth/callback?next=/onboarding` },
  });
  if (error) {
    if (["over_email_send_rate_limit", "over_request_rate_limit", "email_address_not_authorized", "email_address_invalid"].includes(error.code ?? "")) return emailError(error);
    return { error: "Unable to create your account right now. Check your details and try again later." };
  }
  if (!data.session) return { message: "If confirmation is needed, check your inbox and spam folder. If you already have an account, sign in or reset your password; signing up again may not send another email." };
  redirect("/onboarding");
}

export async function logoutAction() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}
