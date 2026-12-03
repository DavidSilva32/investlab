// @vitest-environment jsdom
import { cleanup } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";
import { DashboardWealthSummary } from "@/app/(private)/_components/dashboard-wealth-summary";
import { getPortfolioInsights } from "@/lib/portfolio-insights";

describe("DashboardWealthSummary", () => {
  afterEach(cleanup);

  it("shows known wealth and valued position count without a generic reference date", () => {
    const positions = [
      {
        product: "Tesouro Selic",
        institution: "Tesouro",
        maturityAt: null,
        totalValue: "2500",
        referenceDate: "2026-09-01",
      },
    ];
    const html = renderToStaticMarkup(
      <DashboardWealthSummary
        positions={positions}
        insights={getPortfolioInsights(positions)}
      />,
    );

    expect(html).toContain("Patrimônio conhecido");
    expect(html).toContain("R$");
    expect(html).toMatch(
      /<p class="mt-2 text-3xl font-semibold tracking-tight text-primary tabular-nums sm:text-4xl">R\$/,
    );
    expect(html).toContain("1 de 1");
    expect(html).not.toContain("Data-base");
    expect(html).not.toContain("Dados de 01/09/2026");
    expect(html).not.toContain(
      "Patrimônio da carteira que o InvestLab conhece",
    );
    expect(html).not.toContain("Dos valores registrados");
  });

  it("shows missing values without a generic mixed-date warning", () => {
    const positions = [
      {
        product: "CDB",
        institution: null,
        maturityAt: null,
        totalValue: "2500",
        referenceDate: "2026-09-01",
      },
      {
        product: "Ativo sem valor",
        institution: null,
        maturityAt: null,
        totalValue: null,
        referenceDate: null,
      },
    ];
    const html = renderToStaticMarkup(
      <DashboardWealthSummary
        positions={positions}
        insights={getPortfolioInsights(positions)}
      />,
    );

    expect(html).toContain("1 de 2");
    expect(html).toContain("1 sem valor atual");
    expect(html).not.toContain("Datas-base variadas ou incompletas");
  });

  it("does not surface an individual valuation date in the summary", () => {
    const positions = [
      {
        product: "CDB",
        institution: "Banco",
        maturityAt: null,
        totalValue: "2500",
        estimatedValue: 2550,
        referenceDate: "2026-09-01",
        estimatedThrough: "2026-09-08",
        cdbEstimateStatus: "complete" as const,
      },
    ];
    const html = renderToStaticMarkup(
      <DashboardWealthSummary
        positions={positions}
        insights={getPortfolioInsights(positions)}
      />,
    );

    expect(html).not.toContain("Data-base");
    expect(html).not.toContain("Dados de 08/09/2026");
    expect(html).not.toContain("Dados de 01/09/2026");
  });

  it("keeps mixed valuation dates out of the summary", () => {
    const positions = [
      {
        product: "CDB",
        institution: "Banco",
        maturityAt: null,
        totalValue: "2500",
        estimatedValue: 2550,
        referenceDate: "2026-09-01",
        estimatedThrough: "2026-09-08",
      },
      {
        product: "Tesouro Selic",
        institution: "Tesouro",
        maturityAt: null,
        totalValue: "1000",
        referenceDate: "2026-09-07",
      },
    ];
    const html = renderToStaticMarkup(
      <DashboardWealthSummary
        positions={positions}
        insights={getPortfolioInsights(positions)}
      />,
    );

    expect(html).not.toContain("Datas-base variadas ou incompletas");
    expect(html).not.toContain("Data-base");
    expect(html).not.toContain("Dados de 08/09/2026");
    expect(html).not.toContain("Dados de 07/09/2026");
  });

  it("distinguishes imported, informed, converted and estimated values with source-specific dates", () => {
    const base = {
      product: "Posição fictícia",
      institution: null,
      maturityAt: null,
      totalValue: "2500",
      referenceDate: "2026-09-01",
      canonicalValueCents: "250000",
    };
    const positions = [
      { ...base, canonicalValueSource: "B3_IMPORTED" },
      {
        ...base,
        canonicalValueSource: "B3_IMPORTED",
        referenceDate: "2026-09-05",
      },
      {
        ...base,
        canonicalValueSource: "B3_IMPORTED",
        referenceDate: "2026-02-30",
      },
      {
        ...base,
        canonicalValueSource: "MANUAL_REPORTED",
        canonicalValueCents: "0",
        referenceDate: "2026-09-17",
      },
      {
        ...base,
        canonicalValueSource: "MANUAL_CONVERTED",
        conversionDate: "2026-09-21",
      },
      {
        ...base,
        canonicalValueSource: "CDB_ESTIMATE",
        estimatedThrough: "2026-09-08",
      },
      { ...base, canonicalValueSource: "CDB_ESTIMATE", estimatedThrough: null },
      { ...base, canonicalValueSource: "UNVALUED", canonicalValueCents: null },
      { ...base, canonicalValueSource: "UNKNOWN", referenceDate: null },
    ];
    const html = renderToStaticMarkup(
      <DashboardWealthSummary
        positions={positions}
        insights={getPortfolioInsights(positions)}
      />,
    );

    expect(html).toContain("Origem e data dos valores");
    expect(html).toContain("Valor importado da B3");
    expect(html).toContain("01/09/2026 a 05/09/2026 · 1 sem data");
    expect(html).toContain("Valor informado manualmente");
    expect(html).toContain("17/09/2026");
    expect(html).toContain("Conversão manual para reais");
    expect(html).toContain("21/09/2026");
    expect(html).toContain("Estimativa CDI");
    expect(html).toContain("08/09/2026 · 1 sem data");
    expect(html).toContain("Origem não informada");
    expect(html).toContain("Sem data de referência");
    expect(html).not.toContain("Sem valor disponível");
    expect(html).toContain("8 de 9");
  });

  it("explains when there are no known values or reference dates", () => {
    const html = renderToStaticMarkup(
      <DashboardWealthSummary
        positions={[]}
        insights={getPortfolioInsights([])}
      />,
    );

    expect(html).toContain("Ainda sem valores conhecidos");
    expect(html).toContain("0 de 0");
    expect(html).not.toContain("Origem e data dos valores");
    expect(html).not.toContain("Data-base");
    expect(html).not.toContain("Não informada");
  });
});
