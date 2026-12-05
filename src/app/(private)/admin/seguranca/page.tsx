import { ShieldCheck } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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

  const enabled = user.twoFactorEnabled === true;
  return (
    <AppShell title="Segurança do acesso">
      <section
        className="mx-auto w-full max-w-3xl"
        aria-label="Proteção da conta administrativa"
      >
        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-center gap-3">
              <div className="rounded-lg bg-primary/10 p-2.5 text-primary">
                <ShieldCheck aria-hidden="true" className="size-5" />
              </div>
              <div className="min-w-0 flex-1">
                <CardTitle className="text-lg">
                  <h2>Verificação em duas etapas</h2>
                </CardTitle>
              </div>
              {!enabled && <Badge variant="secondary">Não configurada</Badge>}
            </div>
            <p className="max-w-prose text-sm text-muted-foreground">
              Além da senha, use um código de um aplicativo autenticador para
              proteger a sua conta. Você também encontra esta configuração em
              Meu perfil → Segurança.
            </p>
          </CardHeader>
          <CardContent>
            <AuthenticatorSetup enabled={enabled} />
          </CardContent>
        </Card>
      </section>
    </AppShell>
  );
}
