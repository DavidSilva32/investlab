import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { hasAdminSupportViewCookie } from "@/backend/services/admin-support-view.service";
import { AppShell } from "@/components/app-shell";
import { AuditTrail } from "./_components/audit-trail";

export default async function AdminAuditPage() {
  if (hasAdminSupportViewCookie(await headers())) redirect("/admin");
  return (
    <AppShell title="Trilha de auditoria">
      <section className="mx-auto max-w-6xl space-y-4">
        <header>
          <h2 className="text-xl font-semibold tracking-tight">
            Ações administrativas
          </h2>
          <p className="text-sm text-muted-foreground">
            Acessos de suporte e alterações de conta dos últimos 90 dias.
          </p>
        </header>
        <AuditTrail />
      </section>
    </AppShell>
  );
}
