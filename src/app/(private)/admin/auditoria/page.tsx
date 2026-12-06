import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { hasAdminSupportViewCookie } from "@/backend/services/admin-support-view.service";
import { AppShell } from "@/components/app-shell";
import { AuditTrail } from "./_components/audit-trail";

export default async function AdminAuditPage() {
  if (hasAdminSupportViewCookie(await headers())) redirect("/admin");
  return (
    <AppShell title="Auditoria">
      <section className="w-full min-w-0 space-y-4">
        <header className="max-w-prose">
          <h2 className="text-base font-semibold tracking-tight sm:text-lg">
            Ações administrativas
          </h2>
          <p className="text-sm text-muted-foreground">
            Acessos de suporte e mudanças de conta nos últimos 90 dias.
          </p>
        </header>
        <AuditTrail />
      </section>
    </AppShell>
  );
}
