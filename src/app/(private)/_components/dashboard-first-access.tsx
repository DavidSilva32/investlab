"use client";

import { ExternalLink, Plus, Upload } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export function DashboardFirstAccess({
  onImport,
  onCreateManual,
  readOnly = false,
  contextPending = false,
  contextError = false,
}: {
  onImport: () => void;
  onCreateManual: () => void;
  readOnly?: boolean;
  contextPending?: boolean;
  contextError?: boolean;
}) {
  return (
    <section aria-labelledby="dashboard-first-access-title">
      <Card className="motion-content-reveal overflow-hidden shadow-sm">
        <CardHeader className="gap-2 pb-4">
          <CardTitle id="dashboard-first-access-title" className="text-xl">
            Sua carteira começa aqui
          </CardTitle>
          <CardDescription className="max-w-2xl text-sm leading-relaxed">
            Importe suas posições da B3 ou cadastre um investimento.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3 pt-0 sm:grid-cols-2">
          <div className="flex min-w-0 flex-col items-start gap-4 rounded-xl border bg-card p-4 sm:p-5">
            <div className="space-y-1">
              <p className="text-sm leading-relaxed text-muted-foreground">
                Já tem o arquivo de posições? Revise antes de importar.
              </p>
              {!readOnly && (
                <Link
                  href="https://www.investidor.b3.com.br/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  Acessar Área do Investidor da B3
                  <ExternalLink aria-hidden="true" className="size-3.5" />
                </Link>
              )}
            </div>
            {readOnly && !contextPending && !contextError ? (
              <p className="text-sm font-medium text-muted-foreground">
                Disponível para o titular da conta.
              </p>
            ) : !readOnly ? (
              <Button
                type="button"
                className="min-h-11 w-full justify-start gap-2 sm:w-auto"
                onClick={onImport}
              >
                <Upload aria-hidden="true" className="size-4" />
                Importar arquivo da B3
              </Button>
            ) : null}
          </div>
          <div className="flex min-w-0 flex-col items-start gap-4 rounded-xl border bg-card p-4 sm:p-5">
            <div className="space-y-1">
              <p className="text-sm leading-relaxed text-muted-foreground">
                Sem arquivo? Adicione uma posição por vez.
              </p>
            </div>
            {readOnly && !contextPending && !contextError ? (
              <p className="text-sm font-medium text-muted-foreground">
                Disponível para o titular da conta.
              </p>
            ) : !readOnly ? (
              <Button
                type="button"
                variant="outline"
                className="min-h-11 w-full justify-start gap-2 sm:w-auto"
                onClick={onCreateManual}
              >
                <Plus aria-hidden="true" className="size-4" />
                Cadastrar manualmente
              </Button>
            ) : null}
          </div>
          {contextPending ? (
            <p
              className="text-sm text-muted-foreground sm:col-span-2"
              role="status"
            >
              Verificando o acesso a esta conta. As ações serão liberadas após a
              confirmação.
            </p>
          ) : readOnly && !contextError ? (
            <p className="text-sm text-muted-foreground sm:col-span-2">
              A visualização de suporte é somente leitura. Os cadastros devem
              ser feitos pelo titular da conta.
            </p>
          ) : null}
        </CardContent>
      </Card>
    </section>
  );
}
