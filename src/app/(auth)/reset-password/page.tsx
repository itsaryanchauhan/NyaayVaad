import Link from "next/link";

import { updatePasswordAction } from "@/app/actions/auth";
import { AuthForm } from "@/components/auth/auth-form";
import { AuthShell } from "@/components/auth/auth-shell";
import { getOptionalUser } from "@/lib/auth/user";

export default async function ResetPasswordPage() {
  const user = await getOptionalUser();
  return (
    <AuthShell
      asideTitle="Set a new password for your workspace."
      asideBody="After saving a new password, you will sign in once more to ensure a fresh authenticated session."
    >
      <h1>Choose a new password</h1>
      {user ? (
        <>
          <p>Use at least eight characters. You’ll sign in again after saving your new password.</p>
          <AuthForm action={updatePasswordAction} buttonLabel="Save new password" mode="reset" />
        </>
      ) : (
        <p role="alert">
          Open the password reset link from your email in the browser where you requested it. If the link has expired, request another one.
        </p>
      )}
      <div className="auth-links">
        <p className="auth-switch">
          <Link href="/forgot-password">Request a new reset link</Link>
        </p>
        <p className="auth-switch">
          <Link href="/login">Back to sign in</Link>
        </p>
      </div>
    </AuthShell>
  );
}
