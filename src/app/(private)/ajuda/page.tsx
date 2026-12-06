import { redirect } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { getAuthenticatedUser } from "@/infrastructure/auth/authorization";
import { appHelpLabel } from "@/lib/app-help";
import { getPrivacySupportWhatsAppUrl } from "@/lib/privacy-support";
import { AppHelpContent } from "./_components/app-help-content";

export default async function AppHelpPage() {
  const user = await getAuthenticatedUser();
  if (!user) redirect("/entrar");

  const supportUrl = getPrivacySupportWhatsAppUrl(
    process.env.PRIVACY_SUPPORT_WHATSAPP_NUMBER,
    "beta",
  );

  return (
    <AppShell title={appHelpLabel}>
      <AppHelpContent supportUrl={supportUrl} />
    </AppShell>
  );
}
