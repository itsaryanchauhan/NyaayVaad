import Link from "next/link";

import { requestPasswordResetAction } from "@/app/actions/auth";
import { AuthForm } from "@/components/auth/auth-form";
import { AuthShell } from "@/components/auth/auth-shell";

export default async function ForgotPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const query = await searchParams;
  return (
    <AuthShell
      asideTitle="Recover access to your saved matters."
      asideBody="We will send a one-time password reset link. Open the link in the same browser where you requested it."
    >
      <h1>Reset your password</h1>
      <p>Enter the email you used for your account. We’ll request a secure reset link.</p>
      {query.error ? (
        <p className="form-error" role="alert">
          That reset link is invalid or expired. Request a new link and open it in this browser.
        </p>
      ) : null}
      <AuthForm action={requestPasswordResetAction} buttonLabel="Send reset link" mode="email" />
      <div className="auth-links">
        <p className="auth-switch">
          <Link href="/login">Back to sign in</Link>
        </p>
      </div>
    </AuthShell>
  );
}
