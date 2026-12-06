import { redirect } from "next/navigation";
import { getAuthenticatedUser } from "@/infrastructure/auth/authorization";
import { getPrivacySupportWhatsAppUrl } from "@/lib/privacy-support";
import { PrivacyCenter } from "../_components/privacy-center";

export default async function PrivacyCenterPage() {
  const user = await getAuthenticatedUser();
  if (!user) redirect("/entrar");

  return (
    <PrivacyCenter
      supportUrl={getPrivacySupportWhatsAppUrl(
        process.env.PRIVACY_SUPPORT_WHATSAPP_NUMBER,
      )}
    />
  );
}
