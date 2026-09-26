import Link from "next/link";

import { signupAction } from "@/app/actions/auth";
import { AuthForm } from "@/components/auth/auth-form";

export default function SignupPage() {
  return (
    <main className="auth-page">
      <section className="auth-card">
        <Link className="wordmark" href="/">NyaayVaad</Link>
        <h1>Start with the facts</h1>
        <p>Create an account to organise your legal problem into a clear, saved case profile.</p>
        <AuthForm action={signupAction} buttonLabel="Create account" />
        <p className="auth-switch">Already have an account? <Link href="/login">Sign in</Link></p>
      </section>
    </main>
  );
}
