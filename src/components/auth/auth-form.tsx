"use client";

import { useActionState } from "react";

import type { AuthActionState } from "@/app/actions/auth";

interface AuthFormProps {
  action: (state: AuthActionState, formData: FormData) => Promise<AuthActionState>;
  buttonLabel: string;
}

export function AuthForm({ action, buttonLabel }: AuthFormProps) {
  const [state, formAction, pending] = useActionState(action, {});

  return (
    <form action={formAction} className="auth-form">
      <label>
        Email
        <input name="email" type="email" autoComplete="email" required />
      </label>
      <label>
        Password
        <input name="password" type="password" autoComplete="current-password" minLength={8} required />
      </label>
      {state.error ? <p className="form-error" role="alert">{state.error}</p> : null}
      {state.message ? <p className="form-success" role="status">{state.message}</p> : null}
      <button className="primary-button" disabled={pending} type="submit">
        {pending ? "Working…" : buttonLabel}
      </button>
    </form>
  );
}
