// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import { PositionDetails } from "@/app/(private)/portfolio/_components/portfolio-details";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn() }),
}));

afterEach(cleanup);

it("keeps a single analysis link and reveals the position details by keyboard", async () => {
  const user = userEvent.setup();
  render(
    <PositionDetails
      positions={[
        {
          id: "position-1",
          product: "BB Seguridade",
          assetCode: "BBSE3",
          quantity: "5",
          institution: "Corretora Fictícia",
          indexer: null,
          issuedAt: null,
          maturityAt: null,
          totalValue: "120",
          source: "B3",
        },
      ]}
      analysisTickersByPositionId={new Map([["position-1", "BBSE3"]])}
    />,
  );

  const trigger = screen.getByRole("button", {
    name: "Ver detalhes: BB Seguridade",
  });
  const row = trigger.closest("tr")!;
  const analysis = within(row).getByRole("link", {
    name: "Analisar ação BBSE3",
  });
  expect(
    within(row).getAllByText("BB Seguridade", { exact: true }),
  ).toHaveLength(1);
  expect(analysis.className).toContain(
    "max-md:group-data-[compact=collapsed]/portfolio-row:hidden",
  );
  expect(row.getAttribute("data-compact")).toBe("collapsed");

  trigger.focus();
  await user.keyboard("{Enter}");
  expect(row.getAttribute("data-compact")).toBe("expanded");
  expect(trigger.getAttribute("aria-expanded")).toBe("true");
  expect(within(row).getByRole("link", { name: "Analisar ação BBSE3" })).toBe(
    analysis,
  );
  expect(analysis.getAttribute("href")).toBe("/analises?ticker=BBSE3");
  expect(
    within(row).getByText("Corretora Fictícia").closest("td")?.className,
  ).not.toContain("max-md:hidden");

  await user.keyboard(" ");
  expect(row.getAttribute("data-compact")).toBe("collapsed");
  expect(document.activeElement).toBe(trigger);
});
