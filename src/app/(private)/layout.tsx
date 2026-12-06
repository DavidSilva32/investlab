import type { ReactNode } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getAuthenticatedUser } from "@/infrastructure/auth/authorization";
import { ShellUserProvider } from "@/components/app-shell";
import { readAdminSupportViewToken } from "@/backend/services/admin-support-view.service";
import { privacyCenterService } from "@/backend/services/privacy-center.service";
import { getCurrentTermsVersion } from "@/lib/privacy-policy";
import { TermsAcceptanceGate } from "@/app/(private)/_components/terms-acceptance-gate";

export const dynamic = "force-dynamic";

export default async function PrivateLayout({
  children,
}: Readonly<{ children: ReactNode }>) {
  const requestHeaders = await headers();
  const user = await getAuthenticatedUser(requestHeaders);
  if (!user) redirect("/entrar");
  const termsVersion = getCurrentTermsVersion();
  const hasAcceptedCurrentTerms =
    await privacyCenterService.hasAcceptedCurrentTerms(user.id);

  return (
    <ShellUserProvider
      key={user.id}
      user={{
        id: user.id,
        name: user.name ?? "",
        email: user.email,
        phone: user.phone ?? null,
        role: user.role === "ADMIN" ? "ADMIN" : "USER",
        betaExpiresAt: user.betaExpiresAt?.toISOString() ?? null,
        authenticatorEnabled:
          hasAcceptedCurrentTerms &&
          user.role === "ADMIN" &&
          !readAdminSupportViewToken(requestHeaders)
            ? user.twoFactorEnabled === true
            : undefined,
      }}
    >
      {hasAcceptedCurrentTerms ? (
        children
      ) : (
        <TermsAcceptanceGate version={termsVersion} />
      )}
    </ShellUserProvider>
  );
}
