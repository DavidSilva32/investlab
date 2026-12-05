import { parseAdminAttentionFilter } from "@/lib/admin-access-attention";
import { AppShell } from "@/components/app-shell";
import { AdminUsersClient } from "@/app/(private)/admin/users/_components/admin-users-client";

export const dynamic = "force-dynamic";

export default async function AdminUsersPage({
  searchParams,
}: {
  searchParams: Promise<{ pendencia?: string | string[] }>;
}) {
  const filter = parseAdminAttentionFilter((await searchParams).pendencia);
  return (
    <AppShell title="Pessoas e acessos">
      <AdminUsersClient key={filter} attentionFilter={filter} />
    </AppShell>
  );
}
