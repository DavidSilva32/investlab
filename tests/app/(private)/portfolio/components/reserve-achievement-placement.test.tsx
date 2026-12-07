// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { PortfolioObjectives } from "@/app/(private)/portfolio/_components/portfolio-objectives";
import { QueryClientWrapper } from "../../../../utils/query-client-wrapper";

vi.mock(
  "@/app/(private)/portfolio/_components/portfolio-objective-detail",
  () => ({
    PortfolioObjectiveDetail: () => <p>Detalhes do objetivo fictício</p>,
  }),
);

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
  vi.unstubAllGlobals();
});

const reserve = { id: "reserve-id", kind: "RESERVE", name: "Reserva fictícia" };

it("opens reserve details without an achievement verification button or request", async () => {
  const fetch = vi
    .fn()
    .mockResolvedValue(Response.json({ objectives: [reserve] }));
  vi.stubGlobal("fetch", fetch);
  render(
    <PortfolioObjectives
      navigation={{ open: true, objectiveId: "reserve", screen: null }}
    />,
    { wrapper: QueryClientWrapper },
  );
  await screen.findByText("Detalhes do objetivo fictício");
  expect(screen.queryByRole("button", { name: /Verificar Farol/i })).toBeNull();
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(fetch.mock.calls[0][0]).toContain("/api/portfolio/objectives");
});
