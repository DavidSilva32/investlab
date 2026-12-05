"use client";

import Link from "next/link";
import {
  classifyBetaDeadline,
  type AdminAttentionFilter,
} from "@/lib/admin-access-attention";
import { useEffect, useState } from "react";
import { ChevronDown, Copy, Link2, RefreshCw, UserPlus, X } from "lucide-react";
import { toast } from "sonner";
import {
  AdminOverview,
  type AdminStats,
} from "@/app/(private)/admin/users/_components/admin-overview";
import { getApiMessage } from "@/lib/api-message";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import {
  AdminUsersTable,
  type ManagedUser,
} from "@/app/(private)/admin/users/_components/admin-users-table";

type AccessData = {
  users: ManagedUser[];
  invitations: AccessLink[];
  passwordResets: AccessLink[];
  stats: AdminStats;
  statsAsOf: number;
};

type AccessLink = {
  id: string;
  email: string;
  expiresAt: string;
  status: string;
};

const statusLabels: Record<string, string> = {
  pending: "Pendente",
  used: "Utilizado",
  expired: "Expirado",
  revoked: "Revogado",
};

export function AdminUsersClient({
  initialTab = "people",
  attentionFilter = null,
}: {
  initialTab?: "overview" | "people";
  attentionFilter?: AdminAttentionFilter | null;
}) {
  const [data, setData] = useState<AccessData>();
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionLoading, setActionLoading] = useState(false);
  const [email, setEmail] = useState("");
  const [resetEmail, setResetEmail] = useState("");
  const [issuedLink, setIssuedLink] = useState("");
  const [issuedLabel, setIssuedLabel] = useState("");

  const trialFilter =
    attentionFilter === "beta-a-vencer" || attentionFilter === "beta-vencido"
      ? attentionFilter
      : null;
  const pendingInvitations = attentionFilter === "convites-pendentes";
  const visibleUsers =
    data && trialFilter
      ? data.users.filter(
          (user) =>
            classifyBetaDeadline(user.betaExpiresAt, data.statsAsOf) ===
            trialFilter,
        )
      : (data?.users ?? []);
  const visibleInvitations = pendingInvitations
    ? (data?.invitations ?? []).filter((item) => item.status === "pending")
    : (data?.invitations ?? []);

  async function loadData() {
    setLoading(true);
    setLoadError(null);
    try {
      const response = await fetch("/api/admin/users", { cache: "no-store" });
      const body = await response.json();
      if (!response.ok) {
        setLoadError(
          getApiMessage(body, "Não foi possível carregar os usuários."),
        );
        return;
      }
      setData(body as AccessData);
    } catch {
      setLoadError(
        "Não foi possível carregar os usuários. Verifique sua conexão e tente novamente.",
      );
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    // Start the initial request; state updates happen after its response.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadData();
  }, []);

  async function issueLink(path: string, targetEmail: string, label: string) {
    setActionLoading(true);
    setIssuedLink("");
    try {
      const response = await fetch(path, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: targetEmail }),
      });
      const body = await response.json();
      if (!response.ok) {
        throw new Error(getApiMessage(body, "Não foi possível gerar o link."));
      }
      setIssuedLink(body.url as string);
      setIssuedLabel(label);
      toast.success(
        "Link gerado. Copie e compartilhe diretamente com a pessoa.",
      );
      await loadData();
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Não foi possível gerar o link.",
      );
    } finally {
      setActionLoading(false);
    }
  }

  async function revoke(path: string) {
    try {
      const response = await fetch(path, { method: "DELETE" });
      const body = await response.json();
      if (!response.ok) {
        throw new Error(
          getApiMessage(body, "Não foi possível revogar o link."),
        );
      }
      toast.success("Link revogado.");
      await loadData();
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Não foi possível revogar o link.",
      );
    }
  }

  async function updateUser(
    id: string,
    changes: {
      name?: string;
      role?: "USER" | "ADMIN";
      isActive?: boolean;
      betaExpiresAt?: string;
    },
  ): Promise<boolean> {
    try {
      const response = await fetch(`/api/admin/users/${id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(changes),
      });
      const body = await response.json();
      if (!response.ok) {
        throw new Error(
          getApiMessage(body, "Não foi possível atualizar esta conta."),
        );
      }
      toast.success("Conta atualizada.");
      await loadData();
      return true;
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Não foi possível atualizar esta conta.",
      );
      return false;
    }
  }

  async function deleteUser(
    id: string,
    confirmEmail: string,
  ): Promise<boolean> {
    try {
      const response = await fetch(`/api/admin/users/${id}`, {
        method: "DELETE",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ confirmEmail }),
      });
      const body = await response.json();
      if (!response.ok) {
        toast.error(
          getApiMessage(body, "Não foi possível excluir esta conta."),
        );
        return false;
      }
      toast.success("Conta e dados associados foram excluídos.");
      await loadData();
      return true;
    } catch {
      toast.error("Não foi possível excluir esta conta.");
      return false;
    }
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(
        new URL(issuedLink, window.location.origin).toString(),
      );
      toast.success("Link copiado.");
    } catch {
      toast.error(
        "Não foi possível copiar. Selecione e copie o endereço exibido.",
      );
    }
  }

  return (
    <div className="w-full min-w-0 space-y-6">
      {loadError && (
        <div
          className="flex flex-col gap-3 rounded-xl border border-destructive/30 bg-destructive/5 p-4 sm:flex-row sm:items-center sm:justify-between"
          role="alert"
        >
          <p className="text-sm text-foreground">{loadError}</p>
          <Button
            type="button"
            variant="outline"
            onClick={() => void loadData()}
            disabled={loading}
          >
            <RefreshCw aria-hidden="true" className="size-4" />
            Tentar novamente
          </Button>
        </div>
      )}
      {initialTab === "overview" ? (
        <AdminOverview stats={data?.stats} loading={loading} />
      ) : (
        <div className="space-y-6">
          {attentionFilter ? (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
              <p role="status">
                {pendingInvitations
                  ? "Filtro: convites pendentes"
                  : trialFilter === "beta-a-vencer"
                    ? "Filtro: acessos que vencem nos próximos 7 dias"
                    : "Filtro: acessos vencidos"}
              </p>
              <Link
                href="/admin/usuarios"
                className="inline-flex min-h-10 items-center font-medium text-primary hover:underline"
              >
                Limpar filtro
              </Link>
            </div>
          ) : null}
          <Card>
            <CardHeader>
              <CardTitle>Acessos</CardTitle>
              <CardDescription>
                Convide participantes e gere links de redefinição após confirmar
                a identidade da pessoa. Esta área não mostra carteiras nem
                senhas.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <section aria-labelledby="invite-heading" className="space-y-3">
                <div>
                  <h2 id="invite-heading" className="text-sm font-semibold">
                    Convidar participante
                  </h2>
                  <p className="text-sm text-muted-foreground">
                    O convite fica vinculado a este e-mail e pode ser usado uma
                    vez antes do vencimento.
                  </p>
                </div>
                <form
                  className="flex flex-col gap-3 sm:flex-row"
                  onSubmit={(event) => {
                    event.preventDefault();
                    void issueLink("/api/admin/users", email, "Convite");
                  }}
                >
                  <label className="sr-only" htmlFor="invite-email">
                    E-mail da pessoa convidada
                  </label>
                  <Input
                    id="invite-email"
                    type="email"
                    required
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    placeholder="E-mail da pessoa convidada"
                  />
                  <Button type="submit" disabled={actionLoading}>
                    <UserPlus aria-hidden="true" className="size-4" />
                    Gerar convite
                  </Button>
                </form>
              </section>

              <Collapsible className="border-t pt-3">
                <CollapsibleTrigger asChild>
                  <Button
                    type="button"
                    variant="ghost"
                    className="group w-full justify-between px-2"
                  >
                    Ferramentas de suporte
                    <ChevronDown
                      aria-hidden="true"
                      className="size-4 transition-transform group-data-[state=open]:rotate-180"
                    />
                  </Button>
                </CollapsibleTrigger>
                <CollapsibleContent className="space-y-3 pt-3">
                  <section
                    id="password-reset"
                    aria-labelledby="reset-heading"
                    className="space-y-3"
                  >
                    <div>
                      <h3 id="reset-heading" className="text-sm font-semibold">
                        Redefinir senha
                      </h3>
                      <p className="text-sm text-muted-foreground">
                        Confirme a identidade da pessoa por um canal confiável
                        antes de gerar o link. O link encerra as sessões
                        anteriores.
                      </p>
                    </div>
                    <form
                      className="flex flex-col gap-3 sm:flex-row"
                      onSubmit={(event) => {
                        event.preventDefault();
                        void issueLink(
                          "/api/admin/password-resets",
                          resetEmail,
                          "Link para redefinir senha",
                        );
                      }}
                    >
                      <label className="sr-only" htmlFor="reset-email">
                        E-mail da conta cuja identidade foi confirmada
                      </label>
                      <Input
                        id="reset-email"
                        type="email"
                        required
                        value={resetEmail}
                        onChange={(event) => setResetEmail(event.target.value)}
                        placeholder="E-mail da conta após confirmar a identidade"
                      />
                      <Button
                        type="submit"
                        variant="outline"
                        disabled={actionLoading}
                      >
                        <Link2 aria-hidden="true" className="size-4" />
                        Gerar link para redefinir senha
                      </Button>
                    </form>
                  </section>
                  <AccessLinkList
                    title="Links de redefinição de senha"
                    items={data?.passwordResets ?? []}
                    onRevoke={(id) =>
                      void revoke("/api/admin/password-resets/" + id)
                    }
                    loading={loading}
                  />
                </CollapsibleContent>
              </Collapsible>

              {issuedLink && (
                <div
                  className="space-y-2 rounded-xl border border-primary/30 bg-primary/5 p-4"
                  role="status"
                >
                  <p className="text-sm font-medium">
                    {issuedLabel}: link disponível somente agora
                  </p>
                  <p className="text-sm text-muted-foreground">
                    Copie e envie diretamente à pessoa. O link não será exibido
                    novamente depois que você sair desta tela.
                  </p>
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <Input
                      readOnly
                      aria-label={`${issuedLabel} gerado`}
                      value={new URL(
                        issuedLink,
                        window.location.origin,
                      ).toString()}
                    />
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={() => void copyLink()}
                    >
                      <Copy aria-hidden="true" className="size-4" /> Copiar link
                    </Button>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>

          <Card id="usuarios" className="scroll-mt-24">
            <CardHeader>
              <div className="flex items-center justify-between gap-3">
                <div>
                  <CardTitle>Usuários</CardTitle>
                  <CardDescription>
                    Pesquise contas e convites, confira os acessos e atualize o
                    nome, o papel ou a situação. Dados financeiros não aparecem
                    nesta área. O último acesso fica sem data quando ainda não
                    foi registrado pelo sistema.
                  </CardDescription>
                </div>
                <Button
                  variant="outline"
                  size="icon"
                  aria-label="Atualizar lista de usuários e links"
                  onClick={() => void loadData()}
                >
                  <RefreshCw aria-hidden="true" className="size-4" />
                </Button>
              </div>
            </CardHeader>
            <CardContent className="p-0">
              {loading ? (
                <p className="p-5 text-sm text-muted-foreground" role="status">
                  Carregando usuários…
                </p>
              ) : !data ? null : trialFilter && visibleUsers.length === 0 ? (
                <p role="status" className="p-5 text-sm text-muted-foreground">
                  Nenhum acesso neste filtro.
                </p>
              ) : (
                <AdminUsersTable
                  users={visibleUsers}
                  invitations={[]}
                  onUpdate={updateUser}
                  onDelete={deleteUser}
                />
              )}
            </CardContent>
          </Card>

          {(data || loading) && (
            <>
              <AccessLinkList
                title={pendingInvitations ? "Convites pendentes" : "Convites"}
                items={visibleInvitations}
                showEmpty={pendingInvitations}
                onRevoke={(id) => void revoke(`/api/admin/invitations/${id}`)}
                loading={loading}
              />
            </>
          )}
        </div>
      )}
    </div>
  );
}

function AccessLinkList({
  title,
  items,
  onRevoke,
  loading,
  showEmpty = false,
}: {
  title: string;
  items: AccessLink[];
  onRevoke: (id: string) => void;
  loading: boolean;
  showEmpty?: boolean;
}) {
  if (!loading && items.length === 0 && !showEmpty) return null;

  return (
    <Card id="convites" className="scroll-mt-24">
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <CardDescription>
          Tokens não são armazenados nem exibidos nesta lista.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {loading ? (
          <p role="status">Carregando…</p>
        ) : items.length === 0 ? (
          <p role="status">Nenhum convite pendente.</p>
        ) : (
          <ul className="divide-y">
            {items.map((item) => (
              <li
                className="flex flex-wrap items-center justify-between gap-3 py-3"
                key={item.id}
              >
                <span>
                  <span className="block font-medium">{item.email}</span>
                  <span className="text-sm text-muted-foreground">
                    {statusLabels[item.status] ?? item.status} · expira em{" "}
                    {new Date(item.expiresAt).toLocaleString("pt-BR")}
                  </span>
                </span>
                {item.status === "pending" && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => onRevoke(item.id)}
                  >
                    <X aria-hidden="true" className="size-4" /> Revogar
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
