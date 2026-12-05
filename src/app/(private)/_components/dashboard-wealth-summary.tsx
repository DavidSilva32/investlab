import { ChevronDown } from "lucide-react";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { Card, CardContent } from "@/components/ui/card";
import type {
  PortfolioInsightPosition,
  PortfolioInsights,
} from "@/lib/portfolio-insights";
import {
  portfolioMoneySourceLabels,
  type PortfolioMoneySource,
} from "@/lib/portfolio-money";
import { formatCurrency } from "@/lib/utils";
import { isValidValuationDate } from "@/lib/valuation-date";

const sourceKeys = Object.keys(
  portfolioMoneySourceLabels,
) as PortfolioMoneySource[];

const referenceDateFormatter = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "UTC",
});

function referenceDateLabel(value: string) {
  return referenceDateFormatter.format(new Date(`${value}T00:00:00Z`));
}

function summarizeWealthSources(positions: PortfolioInsightPosition[]) {
  const groups = new Map<
    string,
    { count: number; dates: string[]; undated: number }
  >();

  for (const position of positions) {
    // Only use the provenance of the value actually included in the total.
    if (position.canonicalValueCents == null) continue;
    const source = sourceKeys.find(
      (key) => key === position.canonicalValueSource,
    );
    const label = source
      ? portfolioMoneySourceLabels[source]
      : "Origem não informada";
    const group = groups.get(label) ?? { count: 0, dates: [], undated: 0 };
    const reference =
      source === "CDB_ESTIMATE"
        ? position.estimatedThrough
        : source === "MANUAL_CONVERTED"
          ? position.conversionDate
          : position.referenceDate;

    group.count += 1;
    if (reference && isValidValuationDate(reference))
      group.dates.push(reference);
    else group.undated += 1;
    groups.set(label, group);
  }

  return Array.from(groups, ([label, { count, dates, undated }]) => {
    const orderedDates = dates.sort();
    const first = orderedDates[0];
    const last = orderedDates.at(-1);
    let reference = "Sem data de referência";
    if (first && last) {
      reference =
        first === last
          ? referenceDateLabel(first)
          : `${referenceDateLabel(first)} a ${referenceDateLabel(last)}`;
      if (undated > 0) reference += ` · ${undated} sem data`;
    }
    return { label, count, reference };
  });
}

export function DashboardWealthSummary({
  positions,
  insights,
}: {
  positions: PortfolioInsightPosition[];
  insights: PortfolioInsights;
}) {
  const missingValueCount = insights.unvaluedPositions;
  const sources = summarizeWealthSources(positions);

  return (
    <section aria-labelledby="dashboard-where-am-i">
      <Card className="motion-content-reveal overflow-hidden shadow-sm">
        <CardContent className="grid gap-5 p-5 sm:p-6 lg:grid-cols-[minmax(0,1.5fr)_minmax(10rem,0.7fr)] lg:items-center">
          <div className="min-w-0">
            <h2 id="dashboard-where-am-i" className="text-lg font-semibold">
              Patrimônio conhecido
            </h2>
            <p className="mt-2 text-3xl font-semibold tracking-tight text-primary tabular-nums sm:text-4xl">
              {insights.valuedPositions
                ? formatCurrency(insights.totalValue)
                : "Ainda sem valores conhecidos"}
            </p>
          </div>

          <div className="border-t pt-4 lg:border-l lg:border-t-0 lg:py-2 lg:pl-5">
            <p className="text-xs font-medium text-muted-foreground">
              Posições com valor
            </p>
            <p className="mt-1 text-xl font-semibold tabular-nums">
              {insights.valuedPositions} de {positions.length}
            </p>
            {missingValueCount > 0 && (
              <p className="mt-1 text-xs text-status-warning">
                {missingValueCount} sem valor atual
              </p>
            )}
          </div>
          {sources.length > 0 && (
            <Collapsible className="min-w-0 border-t pt-2 lg:col-span-2">
              <CollapsibleTrigger className="group inline-flex min-h-10 items-center gap-2 rounded text-sm font-medium text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                Origem e data dos valores
                <ChevronDown
                  aria-hidden="true"
                  className="size-4 motion-safe:transition-transform group-data-[state=open]:rotate-180"
                />
              </CollapsibleTrigger>
              <CollapsibleContent
                forceMount
                className="data-[state=closed]:hidden"
              >
                <ul className="mt-3 grid gap-2 sm:grid-cols-2">
                  {sources.map(({ label, count, reference }) => (
                    <li
                      key={label}
                      className="rounded-lg bg-muted/40 px-3 py-2 text-sm"
                    >
                      <span className="font-medium">{label}</span>{" "}
                      <span className="text-muted-foreground">({count})</span>
                      <span className="block text-xs text-muted-foreground">
                        {reference}
                      </span>
                    </li>
                  ))}
                </ul>
              </CollapsibleContent>
            </Collapsible>
          )}
        </CardContent>
      </Card>
    </section>
  );
}
