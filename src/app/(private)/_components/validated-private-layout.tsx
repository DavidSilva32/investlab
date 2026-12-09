import { Suspense, type ReactNode } from "react";
import { achievementsAvailable } from "@/backend/repositories/reserve-achievement.repository";
import { plannerRepository } from "@/backend/repositories/planner.repository";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getAuthenticatedUser } from "@/infrastructure/auth/authorization";
import { ShellUserProvider } from "@/components/app-shell";
import { readAdminSupportViewToken } from "@/backend/services/admin-support-view.service";
import { privacyCenterService } from "@/backend/services/privacy-center.service";
import { privateWhatsAppSupport } from "@/lib/private-whatsapp-support";
import { getCurrentTermsVersion } from "@/lib/privacy-policy";
import { TermsAcceptanceGate } from "@/app/(private)/_components/terms-acceptance-gate";

export async function ValidatedPrivateLayout({
  children,
}: Readonly<{ children: ReactNode }>) {
  const requestHeaders = await headers();
  const user = await getAuthenticatedUser(requestHeaders);
  if (!user) redirect("/entrar");
  const termsVersion = getCurrentTermsVersion();
  const hasAcceptedCurrentTerms =
    await privacyCenterService.hasAcceptedCurrentTerms(user.id);

  const inSupportView =
    user.role === "ADMIN" && Boolean(readAdminSupportViewToken(requestHeaders));

  return (
    <ShellUserProvider
      key={user.id}
      achievementsEnabled={
        hasAcceptedCurrentTerms && !inSupportView && achievementsAvailable()
      }
      supportWhatsAppUrl={
        hasAcceptedCurrentTerms
          ? privateWhatsAppSupport(inSupportView, "beta")
          : null
      }
      user={{
        id: user.id,
        plannerEnabled:
          hasAcceptedCurrentTerms &&
          !inSupportView &&
          (await plannerRepository.canUseWorkspace(user.id).catch(() => false)),
        name: user.name ?? "",
        email: user.email,
        phone: user.phone ?? null,
        role: user.role === "ADMIN" ? "ADMIN" : "USER",
        betaExpiresAt: user.betaExpiresAt?.toISOString() ?? null,
        authenticatorEnabled:
          hasAcceptedCurrentTerms && user.role === "ADMIN" && !inSupportView
            ? user.twoFactorEnabled === true
            : undefined,
      }}
    >
      {hasAcceptedCurrentTerms ? (
        <Suspense fallback={null}>{children}</Suspense>
      ) : (
        <TermsAcceptanceGate version={termsVersion} />
      )}
    </ShellUserProvider>
  );
}
