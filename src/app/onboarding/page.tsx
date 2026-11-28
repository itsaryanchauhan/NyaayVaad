import { redirect } from "next/navigation";

import { AuthShell } from "@/components/auth/auth-shell";
import { OnboardingForm } from "@/components/onboarding/onboarding-form";
import { requireUser } from "@/lib/auth/user";
import { getPrisma } from "@/lib/db/prisma";

export default async function OnboardingPage() {
  const user = await requireUser();
  const profile = await getPrisma().profile.findUnique({ where: { userId: user.id } });
  if (profile?.onboardingDone) redirect("/dashboard");

  return (
    <AuthShell
      asideTitle="Set up your private case workspace."
      asideBody="Once onboarded, you can create cases, upload supporting documents, and run citation-grounded legal research."
    >
      <h1>One detail before we begin</h1>
      <p>Your name helps keep the intake conversation clear and personal.</p>
      <OnboardingForm />
    </AuthShell>
  );
}
