import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { TotalCalculation } from "@/components/total-calculation";
import { isValidValuationDate } from "@/lib/valuation-date";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import type { PortfolioInsights } from "@/lib/portfolio-insights";
import type { PortfolioConcentration } from "@/lib/portfolio-concentration";
import { formatCurrency } from "@/lib/utils";
import { PortfolioDistributionCharts } from "./portfolio-distribution-charts";

import { PortfolioDiagnostics } from "./portfolio-diagnostics";
import type { EmergencyReserveCalculation } from "@/lib/emergency-reserve";
import type { ContributionGuidance } from "@/lib/next-contribution-guidance";
import type { InstrumentKind } from "@/lib/instrument-kind";
export type PortfolioPosition = {
  id: string;
  source?: string;
  product: string;
  assetCode: string | null;
  originalAssetCode?: string | null;
  instrumentKind?: InstrumentKind | null;
  sourceType?: string | null;
  institution: string | null;
  indexer: string | null;
  valuationSource?: "MTM" | "CURVA" | "FECHAMENTO" | "INFORMADO" | null;
  issuedAt: string | null;
  maturityAt: string | null;
  quantity: string;
  unitPrice?: string | null;
  totalValue: string | null;
  reportedTotalValue?: string | null;
  currency?: string;
  valueBasis?: "unit_price" | "total_value";
  positionDate?: string;
  convertedValueBrl?: string | null;
  conversionDate?: string | null;
  estimationBaseDate?: string | null;
  cdiPercentage?: string | null;
  informationalCdiPercentage?: string | null;
  estimatedValue?: number | null;
  estimatedValueCents?: string | null;
  canonicalValueCents?: string | null;
  canonicalValueSource?: string;
  reportedValueCents?: string | null;
  estimatedThrough?: string | null;
  cdbProjectedFromDate?: string | null;
  cdbProjectedThroughDate?: string | null;
  cdbEstimateStatus?: "complete" | "provisional" | "unavailable" | null;
  cdbEstimateLimitation?: string | null;
  classification?: {
    assetClass: string | null;
    subClass: string | null;
    geography: string | null;
  };
};

export type ClassifiedPosition = {
  id: string;
  product: string;
  assetCode?: string | null;
  issuer?: string | null;
  institution?: string | null;
  indexer?: string | null;
  regimeType?: string | null;
  referenceDate?: string | null;
  conversionDate?: string | null;
  estimatedThrough?: string | null;
  totalValue: string | null;
  estimatedValue?: number | null;
  classification: {
    assetClass: string | null;
    subClass: string | null;
    geography: string | null;
  };
};

export function PortfolioOverview({
  positions,
  insights,
  valuationDate,
  classDistribution,
  classificationStatus,
  summaryContent,
  monthlyReviewContent,
  nextContributionGuidance,
  emergencyReserve,
  onReviewClassification,
}: {
  positions: PortfolioPosition[];
  insights: PortfolioInsights;
  valuationDate?: string;
  classDistribution: PortfolioConcentration | null;
  classificationStatus: "loading" | "loaded" | "unavailable";
  summaryContent?: React.ReactNode;
  monthlyReviewContent?: React.ReactNode;
  nextContributionGuidance?: ContributionGuidance;
  emergencyReserve?: EmergencyReserveCalculation;
  onReviewClassification?: (trigger: HTMLElement) => void;
}) {
  const institutionDistribution = insights.chartAllocations.map((item) => ({
    label: item.institution,
    value: item.value,
    percentage: item.percentage,
  }));
  const classItems = classDistribution?.chartGroups.map((item) => ({
    label: item.label,
    value: item.value,
    percentage: item.percentage,
  }));

  const referenceDate =
    valuationDate && isValidValuationDate(valuationDate)
      ? new Intl.DateTimeFormat("pt-BR", {
          dateStyle: "short",
          timeZone: "UTC",
        }).format(new Date(valuationDate + "T00:00:00Z"))
      : "Não informada";

  return (
    <div className="space-y-5">
      <Card className="motion-content-reveal">
        <CardContent className="grid gap-4 p-4 sm:gap-5 sm:p-6 lg:grid-cols-2 lg:divide-x lg:gap-0">
          <div className="min-w-0 lg:px-6 lg:first:pl-0 lg:last:pr-0">
            <p className="text-sm font-medium text-muted-foreground">
              Valor conhecido da carteira
            </p>
            <p className="mt-1 break-words text-2xl font-semibold tracking-tight text-primary tabular-nums sm:text-3xl lg:text-4xl">
              {insights.valuedPositions
                ? formatCurrency(insights.totalValue)
                : "—"}
            </p>
            <TotalCalculation label="Valor conhecido da carteira">
              <dl className="space-y-1">
                <div className="flex flex-wrap justify-between gap-x-2">
                  <dt>Data da consulta</dt>
                  <dd className="font-medium">{referenceDate}</dd>
                </div>
                <div className="flex flex-wrap justify-between gap-x-2">
                  <dt>Posições somadas</dt>
                  <dd className="font-medium">{insights.valuedPositions}</dd>
                </div>
                <div className="flex flex-wrap justify-between gap-x-2">
                  <dt>Sem valor, fora da soma</dt>
                  <dd className="font-medium">{insights.unvaluedPositions}</dd>
                </div>
              </dl>
              <p className="text-xs text-muted-foreground">
                Soma valores em reais informados, importados ou estimados para
                CDBs. As posições podem ter datas diferentes. Esse total não é
                rendimento.
              </p>
            </TotalCalculation>
          </div>
          <div className="border-t pt-4 lg:border-t-0 lg:px-6 lg:pt-0 lg:first:pl-0 lg:last:pr-0">
            <p className="text-sm font-medium text-muted-foreground">
              Posições com valor
            </p>
            <p className="mt-1 text-xl font-semibold tabular-nums sm:text-2xl">
              {insights.valuedPositions} de {positions.length}{" "}
              <span className="text-sm font-normal text-muted-foreground">
                posições com valor
              </span>
            </p>
          </div>
        </CardContent>
      </Card>

      {summaryContent}
      {monthlyReviewContent}

      <PortfolioDistributionCharts
        institutionItems={institutionDistribution}
        classItems={classItems ?? null}
        unclassifiedValue={classDistribution?.unclassifiedValue ?? null}
        unclassifiedPercentage={
          classDistribution?.unclassifiedPercentage ?? null
        }
        loading={classificationStatus === "loading"}
      />

      <div className="grid gap-5 lg:grid-cols-2 lg:items-start">
        <section aria-labelledby="top-positions-heading">
          <Card>
            <CardHeader className="pb-3">
              <h2
                id="top-positions-heading"
                className="text-base font-semibold tracking-tight"
              >
                Principais posições
              </h2>
            </CardHeader>
            <CardContent className="pt-0">
              {insights.topPositions.length ? (
                <ul
                  className="divide-y rounded-lg border"
                  aria-label="Principais posições por valor conhecido"
                >
                  {insights.topPositions
                    .slice(0, 3)
                    .map(({ product, institution, value }, index) => (
                      <li
                        key={`${product}:${institution ?? ""}:${index}`}
                        className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3 px-3 py-3 sm:items-center sm:gap-4 sm:px-5"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium">
                            {product}
                          </p>
                          <p className="truncate text-xs text-muted-foreground">
                            {institution ?? "Instituição não informada"}
                          </p>
                        </div>
                        <div className="shrink-0 text-right">
                          <p className="text-sm font-medium tabular-nums">
                            {formatCurrency(value)}
                          </p>
                        </div>
                      </li>
                    ))}
                </ul>
              ) : (
                <p className="rounded-lg border px-4 py-5 text-sm text-muted-foreground">
                  Ainda não há posições com valor conhecido.
                </p>
              )}
              <Link
                href="/carteira?view=positions"
                className="mt-4 inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline"
              >
                Ver todas as posições <ArrowRight className="size-4" />
              </Link>
            </CardContent>
          </Card>
        </section>

        <PortfolioDiagnostics
          positionCount={positions.length}
          insights={insights}
          classDistribution={classDistribution}
          classificationStatus={classificationStatus}
          nextContributionGuidance={nextContributionGuidance}
          emergencyReserve={emergencyReserve}
          onReviewClassification={onReviewClassification}
        />
      </div>
    </div>
  );
}
