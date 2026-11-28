import Link from "next/link";

import { loginAction } from "@/app/actions/auth";
import { AuthForm } from "@/components/auth/auth-form";
import { AuthShell } from "@/components/auth/auth-shell";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ reset?: string; error?: string }>;
}) {
  const query = await searchParams;
  return (
    <AuthShell
      asideTitle="Every fact, search, and citation stays linked."
      asideBody="Sign in to resume intake, review confirmed case profiles, inspect retrieved judgments, or download verified PDF reports."
    >
      <h1>Continue your case</h1>
      <p>Sign in to return to your saved conversations and case understanding.</p>
      {query.reset === "success" ? (
        <p className="form-success" role="status">
          Password updated. Sign in with your new password.
        </p>
      ) : null}
      {query.error ? (
        <p className="form-error" role="alert">
          That confirmation link could not be used. Request another email and open it in the same browser.
        </p>
      ) : null}
      <AuthForm action={loginAction} buttonLabel="Sign in" />
      <div className="auth-links">
        <p className="auth-switch">
          <Link href="/forgot-password">Forgot password?</Link>
        </p>
        <p className="auth-switch">
          <Link href="/resend-confirmation">Didn’t receive your confirmation email?</Link>
        </p>
        <p className="auth-switch">
          New here? <Link href="/signup">Create an account</Link>
        </p>
      </div>
    </AuthShell>
  );
}
