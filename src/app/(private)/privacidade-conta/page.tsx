import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getAuthenticatedUser } from "@/infrastructure/auth/authorization";
import { readAdminSupportViewToken } from "@/backend/services/admin-support-view.service";
import { privateWhatsAppSupport } from "@/lib/private-whatsapp-support";
import { PrivacyCenter } from "../_components/privacy-center";
import { PlannerConsent } from "../_components/planner-consent";

export default async function PrivacyCenterPage() {
  const requestHeaders = await headers();
  const user = await getAuthenticatedUser(requestHeaders);
  if (!user) redirect("/entrar");
  const inSupportView =
    user.role === "ADMIN" && Boolean(readAdminSupportViewToken(requestHeaders));

  return (
    <PrivacyCenter
      supportUrl={privateWhatsAppSupport(inSupportView, "privacy")}
    >
      {!inSupportView && <PlannerConsent ownerId={user.id} />}
    </PrivacyCenter>
  );
}
