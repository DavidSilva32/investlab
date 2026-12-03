import { formatCurrencyCents } from "@/lib/portfolio-money";
import type { ReserveYieldDisplay } from "@/lib/reserve-yield-display";

const dates = new Intl.DateTimeFormat("pt-BR", { timeZone: "UTC" });
const months = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "UTC",
  month: "long",
  year: "numeric",
});
const rates = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 6 });
const dateAtMidnight = (date: string) => new Date(`${date}T00:00:00Z`);

export function ReserveYieldResult({
  result,
}: {
  result: ReserveYieldDisplay;
}) {
  const projected = result.monthProjectionGrossCents !== null;
  const monthAmount =
    result.monthProjectionGrossCents ??
    result.monthObservedRateScenarioGrossCents;
  return (
    <div className="space-y-2 whitespace-normal">
      <dl className="grid grid-cols-2 gap-2">
        {[
          { label: "Por dia útil", amount: result.dailyGrossCents },
          {
            label: projected ? "Projeção do mês" : "Cenário do mês",
            amount: monthAmount,
          },
        ].map(({ label, amount }) => (
          <div
            key={label}
            className="min-w-0 rounded-lg border bg-background/80 p-2.5"
          >
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd className="mt-0.5 text-base font-bold tabular-nums text-primary">
              {amount === null ? "Indisponível" : formatCurrencyCents(amount)}
            </dd>
          </div>
        ))}
      </dl>
      <p className="text-xs text-muted-foreground">
        {months.format(dateAtMidnight(`${result.month}-01`))} · Valores brutos
        estimados.
        {result.cdiPercentage !== null && (
          <>
            {" "}
            {rates.format(result.cdiPercentage)}% do CDI
            {result.cdiPercentageDefaulted ? " (padrão)" : ""}.
          </>
        )}
      </p>
      {result.projectionUsesOnlyLatestRate && (
        <p className="text-xs text-muted-foreground">
          Projeção com o último CDI nos dias úteis do mês.
        </p>
      )}
      <details className="text-xs text-muted-foreground">
        <summary className="w-fit cursor-pointer rounded text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          Como foi calculado
        </summary>
        <ul className="mt-1.5 list-inside list-disc space-y-1">
          {result.balanceDate && (
            <li>
              Saldo de {formatCurrencyCents(result.balanceCents)} em{" "}
              {dates.format(dateAtMidnight(result.balanceDate))}.
            </li>
          )}
          {result.latestCdiDate && (
            <li>
              CDI do Banco Central em{" "}
              {dates.format(dateAtMidnight(result.latestCdiDate))}
              {result.latestDailyRatePercent &&
                `: ${rates.format(Number(result.latestDailyRatePercent))}% ao dia`}
              .
            </li>
          )}
          {projected && result.projectedMonthCount > 0 && (
            <li>
              {result.projectedMonthCount} dias úteis projetados com o último
              CDI publicado.
            </li>
          )}
          <li>
            Saldo constante, sem IR ou IOF. Não é crédito confirmado pelo banco.
          </li>
        </ul>
      </details>
    </div>
  );
}
