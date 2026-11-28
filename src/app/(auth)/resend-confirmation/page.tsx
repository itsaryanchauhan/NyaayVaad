import Link from "next/link";

import { resendConfirmationAction } from "@/app/actions/auth";
import { AuthForm } from "@/components/auth/auth-form";
import { AuthShell } from "@/components/auth/auth-shell";

export default function ResendConfirmationPage() {
  return (
    <AuthShell
      asideTitle="Verify your email to open your workspace."
      asideBody="Open the emailed confirmation link in the same browser you used to sign up so your session completes cleanly."
    >
      <h1>Confirm your email</h1>
      <p>
        Request another confirmation email for an unconfirmed account. If you already confirmed your email, sign in or reset your password instead.
      </p>
      <AuthForm action={resendConfirmationAction} buttonLabel="Resend confirmation" mode="email" />
      <div className="auth-links">
        <p className="auth-switch">
          <Link href="/login">Back to sign in</Link>
        </p>
        <p className="auth-switch">
          <Link href="/forgot-password">Forgot password?</Link>
        </p>
      </div>
    </AuthShell>
  );
}
