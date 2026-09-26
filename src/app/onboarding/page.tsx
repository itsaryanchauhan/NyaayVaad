import { redirect } from "next/navigation";
import Link from "next/link";

import { OnboardingForm } from "@/components/onboarding/onboarding-form";
import { getPrisma } from "@/lib/db/prisma";
import { requireUser } from "@/lib/auth/user";

export default async function OnboardingPage() {
  const user = await requireUser();
  const profile = await getPrisma().profile.findUnique({ where: { userId: user.id } });
  if (profile?.onboardingDone) redirect("/dashboard");

  return (
    <main className="auth-page">
      <section className="auth-card">
        <Link className="wordmark" href="/">NyaayVaad</Link>
        <h1>One detail before we begin</h1>
        <p>Your name helps keep the intake conversation clear and personal.</p>
        <OnboardingForm />
      </section>
    </main>
  );
}
