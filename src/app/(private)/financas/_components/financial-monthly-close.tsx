import { decimalToCents, formatCurrencyCents } from "@/lib/portfolio-money";
import { TotalCalculation } from "@/components/total-calculation";
import { Card, CardContent } from "@/components/ui/card";

type CategoryAmount = {
  categoryId: string;
  categoryName: string;
  amount: string;
};

const monthFormatter = new Intl.DateTimeFormat("pt-BR", {
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

function displayMonth(value: string) {
  return monthFormatter.format(new Date(`${value}-01T00:00:00Z`));
}

const displayAmount = (value: string | null) =>
  value === null ? "Sem registro" : formatCurrencyCents(decimalToCents(value));

const magnitude = (value: bigint) => (value < 0n ? -value : value);

export function FinancialMonthlyClose({
  month,
  monthInProgress,
  summary,
  expenses,
  previous,
}: {
  month: string;
  monthInProgress: boolean;
  summary: {
    realizedIncome: string | null;
    realizedExpenses: string | null;
    recordedBalance: string | null;
    expectedIncome: string | null;
    expectedExpenses: string | null;
    expectedBalance: string | null;
  };
  expenses: CategoryAmount[];
  previous?: { month: string; expenses: CategoryAmount[] };
}) {
  const previousAmounts = new Map(
    previous?.expenses.map((row) => [
      row.categoryId,
      decimalToCents(row.amount),
    ]),
  );
  const changes = expenses
    .flatMap((row) => {
      const current = decimalToCents(row.amount);
      const prior = previousAmounts.get(row.categoryId);
      if (current === null || prior == null) return [];
      const delta = current - prior;
      return delta === 0n ? [] : [{ ...row, delta }];
    })
    .sort((left, right) =>
      magnitude(right.delta) > magnitude(left.delta)
        ? 1
        : magnitude(right.delta) < magnitude(left.delta)
          ? -1
          : left.categoryName.localeCompare(right.categoryName, "pt-BR"),
    )
    .slice(0, 3);
  const missingRealized =
    summary.realizedIncome === null || summary.realizedExpenses === null;

  return (
    <Card>
      <CardContent className="p-4 sm:p-5">
        <details>
          <summary className="w-fit cursor-pointer rounded text-base font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            Fechamento do mês
          </summary>
          <div className="mt-4 space-y-4 text-sm">
            <p className="text-muted-foreground">
              {displayMonth(month)} ·{" "}
              {monthInProgress ? "Resumo parcial" : "Resumo dos registros"}
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              <section className="min-w-0 rounded-lg border bg-muted/20 p-3">
                <h3 className="font-medium">Realizado</h3>
                <p className="mt-1 text-xs text-muted-foreground">Diferença</p>
                <p className="break-words text-2xl font-semibold tabular-nums">
                  {displayAmount(summary.recordedBalance)}
                </p>
                <TotalCalculation label="Diferença realizada">
                  <dl className="space-y-1">
                    <div className="flex flex-wrap justify-between gap-x-2">
                      <dt>Entradas</dt>
                      <dd className="font-medium tabular-nums">
                        {displayAmount(summary.realizedIncome)}
                      </dd>
                    </div>
                    <div className="flex flex-wrap justify-between gap-x-2">
                      <dt>Saídas</dt>
                      <dd className="font-medium tabular-nums">
                        {displayAmount(summary.realizedExpenses)}
                      </dd>
                    </div>
                  </dl>
                  <p className="text-xs text-muted-foreground">
                    Entradas menos saídas de {displayMonth(month)}. A diferença
                    é o fluxo do período, não o saldo disponível em uma conta.
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Transferências identificadas, compras do cartão e estornos
                    pendentes ficam de fora. Estornos vinculados reduzem a
                    despesa.
                  </p>
                  {missingRealized && (
                    <p className="text-xs text-muted-foreground">
                      Faltam registros de entradas ou saídas. O resultado não é
                      calculado tratando ausência de dados como zero.
                    </p>
                  )}
                </TotalCalculation>
              </section>
              <section className="min-w-0 rounded-lg border bg-muted/20 p-3">
                <h3 className="font-medium">Previsão registrada</h3>
                <dl className="mt-2 space-y-1.5">
                  {[
                    ["Entradas", summary.expectedIncome],
                    ["Saídas", summary.expectedExpenses],
                    ["Diferença", summary.expectedBalance],
                  ].map(([label, value]) => (
                    <div
                      key={label}
                      className="flex flex-wrap items-baseline justify-between gap-x-2"
                    >
                      <dt className="text-muted-foreground">{label}</dt>
                      <dd className="font-medium tabular-nums">
                        {displayAmount(value)}
                      </dd>
                    </div>
                  ))}
                </dl>
              </section>
            </div>
            <section className="border-t pt-3">
              <h3 className="font-medium">O que mudou nas despesas</h3>
              {previous && (
                <p className="mb-2 text-xs text-muted-foreground">
                  Comparação com {displayMonth(previous.month)}. Só considera
                  categorias com valores registrados nos dois períodos.
                </p>
              )}
              {changes.length > 0 ? (
                <ul className="mt-2 space-y-2">
                  {changes.map(({ categoryId, categoryName, delta }) => (
                    <li
                      key={categoryId}
                      className="flex flex-wrap justify-between gap-x-2"
                    >
                      <span>{categoryName}</span>
                      <span className="tabular-nums">
                        {formatCurrencyCents(magnitude(delta))} a
                        {delta > 0n ? " mais" : " menos"}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-muted-foreground">
                  Nenhuma diferença identificada nas categorias comparáveis.
                </p>
              )}
            </section>
          </div>
        </details>
      </CardContent>
    </Card>
  );
}
