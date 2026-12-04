// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock(
  "@/app/(private)/portfolio/_components/portfolio-distribution-charts",
  () => ({
    PortfolioDistributionCharts: ({
      institutionItems,
      classItems,
      unclassifiedValue,
    }: {
      institutionItems: Array<{ label: string }>;
      classItems: Array<{ label: string }> | null;
      unclassifiedValue: number | null;
    }) => (
      <div>
        <p>
          Instituições: {institutionItems.map((item) => item.label).join(", ")}
        </p>
        <p>
          Classes:{" "}
          {classItems?.map((item) => item.label).join(", ") ?? "indisponível"}
        </p>
        <p>Sem classe: {unclassifiedValue ?? "indisponível"}</p>
      </div>
    ),
  }),
);

import {
  PortfolioOverview as PortfolioOverviewComponent,
  type ClassifiedPosition,
  type PortfolioPosition,
} from "@/app/(private)/portfolio/_components/portfolio-overview";
import { getPortfolioInsights } from "@/lib/portfolio-insights";
import { getPortfolioConcentration } from "@/lib/portfolio-concentration";

function PortfolioOverview({
  positions,
  classifiedPositions,
  ...props
}: Omit<
  Parameters<typeof PortfolioOverviewComponent>[0],
  "insights" | "classDistribution"
> & {
  classifiedPositions?: ClassifiedPosition[] | null;
}) {
  return (
    <PortfolioOverviewComponent
      {...props}
      positions={positions}
      insights={getPortfolioInsights(
        positions,
        new Date("2026-09-30T12:00:00-03:00"),
      )}
      classDistribution={
        classifiedPositions
          ? getPortfolioConcentration(classifiedPositions, "assetClass")
          : null
      }
    />
  );
}

function position(
  id: string,
  product: string,
  totalValue: string | null,
  institution: string | null = "Banco A",
): PortfolioPosition {
  return {
    id,
    product,
    assetCode: null,
    quantity: "1",
    institution,
    indexer: null,
    issuedAt: null,
    maturityAt: null,
    totalValue,
  };
}

function classified(
  id: string,
  value: string | null,
  assetClass: string | null,
): ClassifiedPosition {
  return {
    id,
    product: id,
    totalValue: value,
    classification: { assetClass, subClass: null, geography: null },
  };
}

afterEach(cleanup);

describe("PortfolioOverview", () => {
  it("keeps the two-part summary and top-position rows responsive", () => {
    const html = renderToStaticMarkup(
      <PortfolioOverview
        classifiedPositions={[]}
        classificationStatus="loaded"
        positions={[position("1", "Tesouro", "123456.78")]}
      />,
    );

    expect(html).toContain("lg:grid-cols-2 lg:divide-x");
    expect(html).toContain("lg:border-t-0 lg:px-6");
    expect(html).not.toContain("Qualidade dos valores");
    expect(html).toContain(
      "text-2xl font-semibold tracking-tight text-primary tabular-nums sm:text-3xl lg:text-4xl",
    );
    expect(html).toContain(
      "grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3 px-3 py-3 sm:items-center sm:gap-4 sm:px-5",
    );
    expect(html).toContain(
      "mt-4 inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline",
    );
  });

  it("shows known value, completeness, top three values and the full positions path", () => {
    const html = renderToStaticMarkup(
      <PortfolioOverview
        classifiedPositions={[]}
        classificationStatus="loaded"
        positions={[
          position("1", "CDB um", "500"),
          position("2", "CDB dois", "400"),
          position("3", "CDB três", "300"),
          position("4", "CDB quatro", "200"),
          position("5", "CDB cinco", "100"),
          position("6", "CDB seis", "50"),
          position("7", "Sem valor", null),
        ]}
      />,
    );

    expect(html).toContain("Valor conhecido da carteira");
    expect(html).toContain("1.550,00");
    expect(html).toContain("6 de 7");
    expect(html).toContain("posições com valor");
    expect(html).toContain("Principais posições");
    expect(html).not.toContain("Ordenadas pelo maior valor conhecido");
    expect(html).toContain("Ver todas as posições");
    expect(html).toContain("/carteira?view=positions");
    expect(html.indexOf("CDB três")).toBeLessThan(
      html.indexOf("Ver todas as posições"),
    );
    expect(html).toContain("CDB três");
    expect(html).not.toContain("CDB quatro");
    expect(html).not.toContain("CDB seis");
    expect(html).toContain("CDB um");
    expect(html).not.toContain("32,3% da carteira conhecida");
    expect(html).toContain("lg:grid-cols-2");
    expect(html).toContain("Valores ausentes");
  });

  it.each([
    ["2026-12-03", "03/12/2026"],
    ["2026-02-31", "Não informada"],
  ])(
    "shows the reference and disclosed scope without changing the total (%s)",
    async (valuationDate, dateLabel) => {
      const user = userEvent.setup();
      render(
        <PortfolioOverview
          positions={[
            position("a", "Posição", "220"),
            position("b", "Sem valor", null),
          ]}
          classificationStatus="loaded"
          valuationDate={valuationDate}
        />,
      );
      const trigger = screen.getByLabelText(
        "Como foi calculado? Valor conhecido da carteira",
      );
      const details = trigger.closest("details")!;
      expect(details.open).toBe(false);
      expect(details.previousElementSibling?.textContent).toMatch(/220,00/);
      await user.click(trigger);
      expect(details.open).toBe(true);
      expect(details.textContent).toContain(dateLabel);
      expect(details.textContent).toContain("Posições somadas1");
      expect(details.textContent).toContain("Sem valor, fora da soma1");
      expect(details.textContent).toContain("estimados para CDBs");
      expect(details.textContent).toContain("não é rendimento");
    },
  );

  it("shows class coverage and keeps unknown classifications visible", () => {
    const html = renderToStaticMarkup(
      <PortfolioOverview
        positions={[position("1", "Tesouro", "300")]}
        classificationStatus="loaded"
        classifiedPositions={[
          classified("1", "200", "Renda fixa"),
          classified("2", "100", null),
        ]}
      />,
    );

    expect(html).toContain("Classes: Renda fixa, Classe não informada");
    expect(html).toContain("Sem classe: 100");
    expect(html).not.toContain("100,0% da carteira conhecida");
  });

  it("reports provisional, unavailable and upcoming maturity facts", () => {
    const html = renderToStaticMarkup(
      <PortfolioOverview
        classifiedPositions={[]}
        classificationStatus="loaded"
        positions={[
          {
            ...position("1", "CDB provisório", "100"),
            estimatedValue: 105,
            cdbEstimateStatus: "provisional",
          },
          {
            ...position("2", "CDB indisponível", "200"),
            cdbEstimateStatus: "unavailable",
          },
          {
            ...position("3", "Tesouro", "300"),
            maturityAt: "2099-01-01",
          },
        ]}
      />,
    );

    expect(html).toContain("Estimativas de CDB com ressalvas");
    expect(html).not.toContain("Qualidade dos valores");
    expect(html).not.toContain("posições com ressalva");
    expect(html).toContain("Próximo vencimento informado");
    expect(html).toContain("Informação");
  });

  it("keeps one CDB caveat in the actionable diagnostics instead of repeating it in the summary", () => {
    const html = renderToStaticMarkup(
      <PortfolioOverview
        classifiedPositions={[]}
        classificationStatus="loaded"
        positions={[
          {
            ...position("1", "CDB provisório", "100"),
            cdbEstimateStatus: "provisional",
          },
        ]}
      />,
    );

    expect(html).not.toContain("Qualidade dos valores");
    expect(html).not.toContain("1 posição com ressalva");
    expect(html).toContain("Estimativas de CDB com ressalvas");
    expect(html).toContain("Ver posições");
  });

  it("explains empty and unavailable chart data without financial judgment", () => {
    const html = renderToStaticMarkup(
      <PortfolioOverview
        positions={[]}
        classifiedPositions={null}
        classificationStatus="unavailable"
      />,
    );

    expect(html).toContain("Ainda não há posições com valor conhecido.");
    expect(html).toContain("Classes: indisponível");
    expect(html).toContain("Sem classe: indisponível");
    expect(html).toContain("Adicione suas posições para começar.");
  });

  it("uses neutral wording for zero-value positions and plural attention counts", () => {
    const html = renderToStaticMarkup(
      <PortfolioOverview
        classifiedPositions={[]}
        classificationStatus="loaded"
        positions={[
          position("1", "Zero", "0", null),
          {
            ...position("2", "Sem valor dois", null),
            cdbEstimateStatus: "provisional",
          },
          {
            ...position("3", "Sem valor três", null),
            cdbEstimateStatus: "provisional",
          },
          {
            ...position("4", "CDB pendente quatro", null),
            cdbEstimateStatus: "unavailable",
          },
          {
            ...position("5", "CDB pendente cinco", null),
            cdbEstimateStatus: "unavailable",
          },
        ]}
      />,
    );

    expect(html).toContain("Instituição não informada");
    expect(html).not.toContain("0,0% da carteira conhecida");
    expect(html).toContain("Valores ausentes");
    expect(html).toContain("Estimativas de CDB com ressalvas");
    expect(html).not.toContain("Não foi possível atualizar 2 estimativas");
  });
});
