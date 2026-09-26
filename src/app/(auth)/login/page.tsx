import Link from "next/link";

import { loginAction } from "@/app/actions/auth";
import { AuthForm } from "@/components/auth/auth-form";

export default function LoginPage() {
  return (
    <main className="auth-page">
      <section className="auth-card">
        <Link className="wordmark" href="/">NyaayVaad</Link>
        <h1>Continue your case</h1>
        <p>Sign in to return to your saved conversations and case understanding.</p>
        <AuthForm action={loginAction} buttonLabel="Sign in" />
        <p className="auth-switch">New here? <Link href="/signup">Create an account</Link></p>
      </section>
    </main>
  );
}
