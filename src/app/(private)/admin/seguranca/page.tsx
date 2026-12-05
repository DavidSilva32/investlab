import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getAuthenticatedUser } from "@/infrastructure/auth/authorization";
import { readAdminSupportViewToken } from "@/backend/services/admin-support-view.service";
import { AuthenticatorSetup } from "./_components/authenticator-setup";

export default async function AdministrativeSecurityPage() {
  const requestHeaders = await headers();
  const user = await getAuthenticatedUser(requestHeaders);
  if (!user) redirect("/entrar");
  if (user.role !== "ADMIN" || readAdminSupportViewToken(requestHeaders))
    redirect("/admin");

  return (
    <main className="space-y-5">
      <h1 className="text-2xl font-semibold">Segurança do acesso</h1>
      <div className="space-y-4 rounded-xl border bg-card p-5">
        <h2 className="text-lg font-semibold">Verificação em duas etapas</h2>
        <AuthenticatorSetup enabled={user.twoFactorEnabled === true} />
      </div>
    </main>
  );
}
