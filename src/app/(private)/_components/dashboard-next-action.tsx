import Link from "next/link";
import { ArrowRight, ClipboardList } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { newFinancialEntryHref } from "@/lib/financial-entry-navigation";
import type { EmergencyReserveCalculation } from "@/lib/emergency-reserve";

export type DashboardNextActionData = {
  kind:
    | "record-month"
    | "missing-values"
    | "reserve-setup"
    | "reserve-below-target";
  title: string;
  detail: string;
  label: string;
  href: string;
};

type DashboardPriorityInput = {
  missingValueCount: number;
  reserve?: EmergencyReserveCalculation;
  financeCompleteness?: "no_data" | "recorded_only";
};

export function getDashboardNextActions({
  missingValueCount,
  reserve,
  financeCompleteness,
}: DashboardPriorityInput): DashboardNextActionData[] {
  const actions: DashboardNextActionData[] = [];
  if (financeCompleteness === "no_data") {
    actions.push({
      kind: "record-month",
      title: "Registre o movimento deste mês",
      detail: "Ainda não há entradas ou saídas registradas para este período.",
      label: "Registrar lançamento",
      href: newFinancialEntryHref,
    });
  }
  if (missingValueCount > 0) {
    actions.push({
      kind: "missing-values",
      title: "Revise as posições sem valor atual",
      detail:
        "Valores ausentes deixam o total conhecido e a distribuição incompletos.",
      label: "Revisar carteira",
      href: "/carteira?view=positions",
    });
  }
  if (
    reserve &&
    (reserve.monthlyExpenses === null || reserve.status === "not_configured")
  ) {
    actions.push({
      kind: "reserve-setup",
      title: "Complete a configuração da reserva",
      detail:
        "Informe suas despesas e defina sua meta pessoal para acompanhar a cobertura.",
      label: "Configurar reserva",
      href: "/carteira?panel=objectives&objective=reserve&screen=reserve-settings",
    });
  } else if (
    reserve?.status === "below_target" &&
    reserve.difference !== null
  ) {
    actions.push({
      kind: "reserve-below-target",
      title: "Acompanhe a evolução da reserva",
      detail: "O saldo informado está abaixo da meta pessoal que você definiu.",
      label: "Revisar minha reserva",
      href: "/carteira?panel=objectives&objective=reserve",
    });
  }
  return actions;
}

export function DashboardNextAction({
  actions,
}: {
  actions: DashboardNextActionData[];
}) {
  if (actions.length === 0) return null;

  return (
    <section aria-labelledby="dashboard-next-action-title">
      <Card className="border-primary/20">
        <CardContent className="p-4 sm:p-5">
          <div className="flex items-center gap-3">
            <span className="grid size-9 shrink-0 place-items-center rounded-full bg-primary/10 text-primary">
              <ClipboardList aria-hidden="true" className="size-4" />
            </span>
            <h2
              id="dashboard-next-action-title"
              className="text-lg font-semibold"
            >
              Próximas ações
            </h2>
          </div>
          <ul className="mt-4 divide-y divide-border">
            {actions.map((action) => (
              <li
                key={action.kind}
                className="flex flex-col gap-1 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between sm:gap-4"
              >
                <div className="min-w-0">
                  <p className="text-sm font-semibold">{action.title}</p>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {action.detail}
                  </p>
                </div>
                <Link
                  href={action.href}
                  className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-md px-1 text-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {action.label}
                  <ArrowRight aria-hidden="true" className="size-4" />
                </Link>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
    </section>
  );
}
