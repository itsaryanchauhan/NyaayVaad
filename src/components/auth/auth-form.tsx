"use client";

import { Eye, EyeOff } from "lucide-react";
import { useActionState, useState } from "react";

import type { AuthActionState } from "@/app/actions/auth";

interface AuthFormProps {
  action: (state: AuthActionState, formData: FormData) => Promise<AuthActionState>;
  buttonLabel: string;
  mode?: "login" | "signup" | "email" | "reset";
}

export function AuthForm({ action, buttonLabel, mode = "login" }: AuthFormProps) {
  const [state, formAction, pending] = useActionState(action, {});
  const [showPassword, setShowPassword] = useState(false);

  return (
    <form action={formAction} className="auth-form">
      {mode !== "reset" ? (
        <label>
          Email
          <input name="email" type="email" autoComplete="email" required />
        </label>
      ) : null}
      {mode !== "email" ? (
        <label>
          {mode === "reset" ? "New password" : "Password"}
          <div className="password-field">
            <input
              name="password"
              type={showPassword ? "text" : "password"}
              autoComplete={mode === "login" ? "current-password" : "new-password"}
              minLength={8}
              required
            />
            <button
              type="button"
              className="password-toggle"
              aria-label={showPassword ? "Hide password" : "Show password"}
              onClick={() => setShowPassword((visible) => !visible)}
            >
              {showPassword ? <EyeOff size={15} aria-hidden="true" /> : <Eye size={15} aria-hidden="true" />}
            </button>
          </div>
        </label>
      ) : null}
      {mode === "reset" ? (
        <label>
          Confirm new password
          <input
            name="confirmPassword"
            type={showPassword ? "text" : "password"}
            autoComplete="new-password"
            minLength={8}
            required
          />
        </label>
      ) : null}
      {state.error ? (
        <p className="form-error" role="alert">
          {state.error}
        </p>
      ) : null}
      {state.message ? (
        <p className="form-success" role="status">
          {state.message}
        </p>
      ) : null}
      <button className="primary-button" disabled={pending} type="submit">
        {pending ? "Working…" : buttonLabel}
      </button>
    </form>
  );
}
