import Link from "next/link";

import { signupAction } from "@/app/actions/auth";
import { AuthForm } from "@/components/auth/auth-form";
import { AuthShell } from "@/components/auth/auth-shell";

export default function SignupPage() {
  return (
    <AuthShell
      asideTitle="Begin with a clear factual chronology."
      asideBody="Your cases, attached documents, and research snapshots remain private to your account with explicit confirmation before research starts."
    >
      <h1>Start with the facts</h1>
      <p>Create an account to organise your legal problem into a clear, saved case profile.</p>
      <AuthForm action={signupAction} buttonLabel="Create account" mode="signup" />
      <div className="auth-links">
        <p className="auth-switch">
          <Link href="/resend-confirmation">Resend confirmation email</Link>
        </p>
        <p className="auth-switch">
          <Link href="/forgot-password">Already registered but forgot your password?</Link>
        </p>
        <p className="auth-switch">
          Already have an account? <Link href="/login">Sign in</Link>
        </p>
      </div>
    </AuthShell>
  );
}
