"use client";

import { useId, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { MonthlyPortfolioReview } from "@/backend/services/monthly-portfolio-review";
import type { PortfolioSourcePosition } from "@/backend/services/portfolio-source-evidence";
import { ApiError, apiRequest } from "@/lib/api-client";
import { notifyAchievementsUpdated } from "@/components/achievements/achievement-host";
import { resolvePositionMoney } from "@/lib/portfolio-money";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import type { PortfolioPosition } from "./portfolio-overview";

const status: Record<PortfolioSourcePosition["status"], string> = {
  reported: "Valor registrado",
  "no-value": "Sem valor em reais",
  "method-unknown": "Método ou identificação não confirmado",
  "date-missing": "Data da posição ou do câmbio ausente",
  "history-missing": "Sem histórico completo",
  linked: "Conciliada na B3, sem contar duas vezes",
  "linked-b3-missing": "Posição vinculada, mas ausente neste extrato da B3",
};
const methods = {
  MTM: "Marcação a mercado",
  CURVA: "Valor na curva no arquivo",
  FECHAMENTO: "Valor de fechamento",
  INFORMADO: "Valor informado no arquivo",
};

function date(value?: string | null) {
  return value && /^\d{4}-\d{2}-\d{2}$/.test(value)
    ? value.split("-").reverse().join("/")
    : "sem data";
}

function Positions({ rows }: { rows: PortfolioSourcePosition[] }) {
  return (
    <ul className="divide-y">
      {rows.map((row, index) => (
        <li
          key={index}
          className="flex flex-wrap justify-between gap-x-3 gap-y-1 py-2"
        >
          <span className="min-w-0 break-words font-medium">{row.label}</span>
          <span className="text-muted-foreground">
            {status[row.status]} · {date(row.referenceDate)}
            {row.method && ` · ${methods[row.method]}`}
            {row.conversionDate && ` · Câmbio de ${date(row.conversionDate)}`}
          </span>
        </li>
      ))}
    </ul>
  );
}

type ScopedPortfolioReview = MonthlyPortfolioReview & {
  qualification?: {
    status: "ready" | "confirmed" | "blocked";
    revision?: string;
  };
};

type Attestation = { scope: string; choice: "none-known" | "outside" };

export function PortfolioSourceEvidencePanel({
  owner,
  period,
  currentPositions,
  valuationDate,
  notes = [],
}: {
  owner: string;
  period: string;
  currentPositions: PortfolioPosition[];
  valuationDate?: string;
  notes?: string[];
}) {
  const [open, setOpen] = useState(false);
  const [attestation, setAttestation] = useState<Attestation>();
  const groupName = useId();
  const client = useQueryClient();
  const pending = useRef(false);
  const queryKey = [
    "portfolio",
    "monthly-source-evidence",
    owner,
    period,
  ] as const;
  const query = useQuery({
    queryKey,
    queryFn: ({ signal }) =>
      apiRequest<ScopedPortfolioReview>(
        `/api/portfolio/monthly-review?period=${encodeURIComponent(period)}&evidence=1`,
        { signal, headers: { "x-portfolio-expected-owner": owner } },
        "Não foi possível consultar as fontes do fechamento.",
      ),
    enabled: open,
    retry: false,
  });
  const review =
    query.isSuccess && query.data.selectedPeriod === period
      ? query.data
      : undefined;
  const evidence = review?.evidence;
  const qualification = review?.qualification;
  const revision = qualification?.revision;
  const scope = JSON.stringify([owner, period, revision]);
  const choice = attestation?.scope === scope ? attestation.choice : undefined;
  const confirmed = Boolean(revision && qualification?.status === "confirmed");
  const ready = Boolean(
    evidence && revision && qualification?.status === "ready",
  );
  const save = useMutation({
    mutationFn: (currentRevision: string) =>
      apiRequest<{ status: "confirmed"; earned: boolean }>(
        "/api/portfolio/monthly-review",
        {
          method: "POST",
          headers: { "x-portfolio-expected-owner": owner },
          body: JSON.stringify({
            period,
            revision: currentRevision,
            attestation: "none-known",
          }),
        },
      ),
    onSuccess: async (result, savedRevision) => {
      if (result.status === "confirmed") {
        await client.cancelQueries({ queryKey });
        client.setQueryData<ScopedPortfolioReview>(queryKey, (current) =>
          current?.qualification?.revision === savedRevision
            ? {
                ...current,
                qualification: { status: "confirmed", revision: savedRevision },
              }
            : current,
        );
        if (result.earned) notifyAchievementsUpdated();
        await client.invalidateQueries({ queryKey });
      }
    },
    onError: async (error) => {
      if (
        error instanceof ApiError &&
        (error.status === 409 || error.status === 403)
      ) {
        setAttestation(undefined);
        await client.invalidateQueries({ queryKey });
      }
    },
    onSettled: () => {
      pending.current = false;
    },
  });

  const currentGaps = currentPositions.flatMap((position) => {
    const source =
      position.canonicalValueSource ?? resolvePositionMoney(position).source;
    if (source !== "CDB_ESTIMATE" && source !== "UNVALUED") return [];
    return [
      {
        id: position.id,
        label: position.assetCode?.trim() || position.product,
        missing: source === "UNVALUED",
        reference: date(
          source === "CDB_ESTIMATE"
            ? position.estimatedThrough
            : (position.positionDate ?? valuationDate),
        ),
      },
    ];
  });

  return (
    <Collapsible
      open={open}
      onOpenChange={setOpen}
      className="border-t pt-2 text-sm"
    >
      <CollapsibleTrigger className="min-h-11 font-medium text-left underline-offset-4 hover:underline">
        Ver fontes e cobertura do fechamento
      </CollapsibleTrigger>
      <CollapsibleContent className="space-y-3 pb-2">
        <p className="text-muted-foreground">
          Cobertura não comprovada. Estes são os registros conhecidos do
          InvestLab. Fontes externas, mesmo declaradas, não são verificadas
          aqui.
        </p>
        {notes.length > 0 && (
          <ul className="list-disc space-y-1 pl-5 text-muted-foreground">
            {notes.map((note) => (
              <li key={note}>{note}</li>
            ))}
          </ul>
        )}
        {query.isPending && (
          <p role="status">Carregando fontes do fechamento…</p>
        )}
        {!query.isPending && !evidence && (
          <p role="status">
            Não foi possível mostrar os detalhes deste mês.{" "}
            <button
              type="button"
              className="min-h-11 underline"
              onClick={() => void query.refetch()}
            >
              Tentar novamente
            </button>
          </p>
        )}
        {evidence && (
          <>
            <section
              aria-label="Posições da B3"
              className="rounded-md border p-3"
            >
              <h3 className="font-medium">B3</h3>
              <p className="text-muted-foreground">
                {evidence.b3.referenceDate
                  ? `Referência do arquivo: ${date(evidence.b3.referenceDate)}`
                  : "Sem arquivo B3 neste mês."}
              </p>
              {evidence.b3.positions.length > 0 && (
                <Positions rows={evidence.b3.positions} />
              )}
              {evidence.b3.referenceDate &&
                evidence.b3.positions.length === 0 && (
                  <p>Arquivo sem posições identificadas.</p>
                )}
            </section>
            <section
              aria-label="Posições manuais"
              className="rounded-md border p-3"
            >
              <h3 className="font-medium">Valores informados manualmente</h3>
              {evidence.manual.length > 0 ? (
                <Positions rows={evidence.manual} />
              ) : (
                <p>Nenhuma posição manual conhecida para este fechamento.</p>
              )}
            </section>
          </>
        )}
        {confirmed && (
          <p role="status" className="text-muted-foreground">
            Escopo do fechamento confirmado para este mês.
          </p>
        )}
        {ready && (
          <fieldset className="space-y-2 border-t pt-2">
            <legend className="text-sm font-medium">
              Fontes consideradas neste mês
            </legend>
            <p className="text-muted-foreground">
              Confira se há outras fontes com posições que deveriam entrar neste
              fechamento.
            </p>
            <label className="flex min-h-11 items-center gap-2">
              <input
                type="radio"
                name={groupName}
                checked={choice === "none-known"}
                disabled={save.isPending || query.isFetching}
                onChange={() => {
                  save.reset();
                  setAttestation({ scope, choice: "none-known" });
                }}
              />
              Não conheço outras fontes para este fechamento
            </label>
            <label className="flex min-h-11 items-center gap-2">
              <input
                type="radio"
                name={groupName}
                checked={choice === "outside"}
                disabled={save.isPending || query.isFetching}
                onChange={() => {
                  save.reset();
                  setAttestation({ scope, choice: "outside" });
                }}
              />
              Há fontes fora do InvestLab
            </label>
            {choice === "outside" && (
              <p role="status" className="text-muted-foreground">
                Este fechamento não cobre as outras fontes. A confirmação fica
                indisponível.
              </p>
            )}
            <button
              type="button"
              className="min-h-11 rounded-md border px-3 disabled:opacity-50"
              disabled={
                choice !== "none-known" || save.isPending || query.isFetching
              }
              onClick={() => {
                if (
                  !ready ||
                  !revision ||
                  pending.current ||
                  query.isFetching ||
                  choice !== "none-known"
                )
                  return;
                pending.current = true;
                save.mutate(revision);
              }}
            >
              Confirmar escopo deste fechamento
            </button>
          </fieldset>
        )}
        {save.isError && (
          <p role="alert" className="text-destructive">
            {save.error instanceof ApiError && save.error.status === 409
              ? "O fechamento mudou. Revise as fontes antes de confirmar novamente."
              : "Não foi possível confirmar o escopo agora."}
          </p>
        )}
        {currentGaps.length > 0 && (
          <section
            aria-label="Pendências na carteira atual"
            className="rounded-md border p-3"
          >
            <h3 className="font-medium">Pendências na carteira atual</h3>
            <p className="text-muted-foreground">
              Não são evidência do fechamento selecionado.
            </p>
            <ul className="divide-y">
              {currentGaps.map(({ id, label, missing, reference }) => (
                <li
                  key={id}
                  className="flex flex-wrap justify-between gap-x-3 gap-y-1 py-2"
                >
                  <span className="min-w-0 break-words">{label}</span>
                  <span className="text-muted-foreground">
                    {missing ? "Sem valor em reais" : "Estimativa CDI"} ·{" "}
                    {reference}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}
      </CollapsibleContent>
    </Collapsible>
  );
}
