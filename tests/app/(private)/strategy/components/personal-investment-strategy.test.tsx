// @vitest-environment jsdom
import {
  act,
  cleanup,
  fireEvent,
  render as rtlRender,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PersonalInvestmentStrategy } from "@/app/(private)/strategy/_components/personal-investment-strategy";
import { QueryClientWrapper } from "../../../../utils/query-client-wrapper";

const render = (ui: Parameters<typeof rtlRender>[0]) =>
  rtlRender(ui, { wrapper: QueryClientWrapper });

const baseData = {
  valuationDate: "2026-10-02",
  valuationDates: ["2026-10-02"],
  valuationDatesComplete: true,
  portfolioWealth: {
    knownValueCents: "100000",
    unvaluedPositionCount: 0,
    positionCount: 4,
    positionsWithoutMaturityDate: 0,
    unclassifiedKnownValueCents: "0",
    unclassifiedPositionCount: 0,
    classes: [
      {
        id: "fixed_income",
        label: "Renda fixa",
        knownValueCents: "40000",
        currentPercentage: 40,
      },
      {
        id: "brazilian_equities",
        label: "Ações e BDRs",
        knownValueCents: "30000",
        currentPercentage: 30,
      },
      {
        id: "international_etfs",
        label: "ETFs internacionais",
        knownValueCents: "20000",
        currentPercentage: 20,
      },
      {
        id: "fiis",
        label: "Fundos imobiliários (FIIs)",
        knownValueCents: "10000",
        currentPercentage: 10,
      },
    ],
  },
  strategyWealth: {
    complete: true,
    limitation: null,
    knownValueCents: "100000",
    excludedBalanceCents: "0",
    excludedObjectives: [],
    missingObjectiveNames: [],
    classes: [
      {
        id: "fixed_income",
        label: "Renda fixa",
        knownValueCents: "40000",
        currentPercentage: 40,
      },
      {
        id: "brazilian_equities",
        label: "Ações e BDRs",
        knownValueCents: "30000",
        currentPercentage: 30,
      },
      {
        id: "international_etfs",
        label: "ETFs internacionais",
        knownValueCents: "20000",
        currentPercentage: 20,
      },
      {
        id: "fiis",
        label: "Fundos imobiliários (FIIs)",
        knownValueCents: "10000",
        currentPercentage: 10,
      },
    ],
  },
  savedAllocationPercentages: null,
  allocationActive: false,
};

Object.defineProperty(globalThis, "ResizeObserver", {
  configurable: true,
  value: class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
});

function jsonResponse(body: unknown, ok = true) {
  return Promise.resolve({ ok, json: () => Promise.resolve(body) });
}

function opportunitiesResponse() {
  return {
    opportunities: [],
    asOf: "2026-10-02",
    classificationStatus: "resolved",
    classificationLookupFailures: 0,
    settings: { bazinTargetYield: 6, initializedAt: null },
  };
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("PersonalInvestmentStrategy", () => {
  it("loads the dated allocation of the whole portfolio", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse(baseData)));
    render(<PersonalInvestmentStrategy />);

    expect(screen.getByRole("status").getAttribute("aria-label")).toBe(
      "Carregando a carteira e os valores atuais…",
    );
    expect(await screen.findByText("Patrimônio da carteira")).toBeTruthy();
    expect(screen.getByText(/R\$\s*1\.000,00/)).toBeTruthy();
    expect(screen.getByText(/02\/10\/2026/)).toBeTruthy();
    expect(screen.getByText("Distribuição por classe")).toBeTruthy();
    expect(
      screen.queryByText(
        /Estratégia de longo prazo; Reserva e objetivos pessoais ficam fora dos percentuais\./,
      ),
    ).toBeNull();
    expect(screen.queryByText(/Datas dos valores:/)).toBeNull();
    expect(screen.queryByText("O que importa para você?")).toBeNull();
    expect(screen.getByText(/não identifica recomendações/)).toBeTruthy();
  });

  it("does not show objective balances or their source dates above the strategy", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        jsonResponse({
          ...baseData,
          strategyWealth: {
            ...baseData.strategyWealth,
            knownValueCents: "44000",
            excludedBalanceCents: "56000",
            excludedObjectives: [
              {
                id: "reserve-id",
                name: "Reserva",
                amountCents: "56000",
                observedOn: "2026-11-14",
              },
            ],
            classes: [
              {
                id: "fixed_income",
                label: "Renda fixa",
                knownValueCents: "0",
                currentPercentage: 0,
              },
              ...baseData.strategyWealth.classes.slice(1),
            ],
          },
        }),
      ),
    );
    render(<PersonalInvestmentStrategy />);

    expect(await screen.findByText("Distribuição por classe")).toBeTruthy();
    expect(screen.queryByText(/Reserva: R\$/)).toBeNull();
    expect(screen.queryByText(/14\/11\/2026/)).toBeNull();
    expect(screen.queryByText(/Estratégia de longo prazo/)).toBeNull();
    expect(
      screen.queryByText(
        "A estratégia considera apenas investimentos de longo prazo",
      ),
    ).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("does not show explanatory text for incomplete objectives", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        jsonResponse({
          ...baseData,
          strategyWealth: {
            ...baseData.strategyWealth,
            complete: false,
            limitation: "missing_objective_balance",
            excludedObjectives: [
              {
                id: "travel-id",
                name: "Viagem",
                amountCents: null,
                observedOn: null,
              },
            ],
          },
        }),
      ),
    );
    render(<PersonalInvestmentStrategy />);

    expect(await screen.findByText("Distribuição por classe")).toBeTruthy();
    expect(screen.queryByText(/Informe os saldos dos objetivos/)).toBeNull();
    expect(screen.queryByText(/Viagem: saldo não informado/)).toBeNull();
  });

  it("does not show explanatory text when objective balances exceed fixed income", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        jsonResponse({
          ...baseData,
          strategyWealth: {
            ...baseData.strategyWealth,
            complete: false,
            limitation: "objective_balances_exceed_fixed_income",
            excludedObjectives: [
              {
                id: "travel-id",
                name: "Viagem",
                amountCents: "15000",
                observedOn: null,
              },
            ],
          },
        }),
      ),
    );
    render(<PersonalInvestmentStrategy />);

    expect(await screen.findByText("Distribuição por classe")).toBeTruthy();
    expect(screen.queryByText("Viagem: R$ 150,00")).toBeNull();
    expect(screen.queryByText(/superam a renda fixa reconhecida/)).toBeNull();
  });

  it("retries after a blocking load error", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce(
          jsonResponse({ message: "Falha temporária." }, false),
        )
        .mockResolvedValueOnce(jsonResponse(baseData)),
    );
    const user = userEvent.setup();
    render(<PersonalInvestmentStrategy />);

    expect(await screen.findByText("Falha temporária.")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Tentar novamente" }));

    expect(await screen.findByText("Patrimônio da carteira")).toBeTruthy();
    expect(
      vi
        .mocked(fetch)
        .mock.calls.filter(([url]) => url === "/api/portfolio/strategy"),
    ).toHaveLength(2);
  });

  it("shows a page skeleton while loading and converts a hung request into a retryable error", async () => {
    vi.useFakeTimers();
    vi.stubGlobal(
      "fetch",
      vi.fn(() => new Promise<Response>(() => undefined)),
    );
    render(<PersonalInvestmentStrategy />);
    expect(
      screen.getByRole("status", {
        name: "Carregando a carteira e os valores atuais…",
      }),
    ).toBeTruthy();

    await act(async () => {
      // React Query schedules the query function after notifying its observer.
      // Flush that microtask before advancing the request timeout itself.
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(fetch).toHaveBeenCalledTimes(1);
    await act(async () => {
      await vi.runAllTimersAsync();
    });

    expect(
      screen.getByText(
        /A carteira demorou mais que 30 segundos para responder/,
      ),
    ).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "Tentar novamente" }),
    ).toBeTruthy();
  });

  it("does not show valuation coverage notes above the strategy", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        jsonResponse({
          ...baseData,
          valuationDates: ["2026-09-30", "2026-10-02"],
          portfolioWealth: {
            ...baseData.portfolioWealth,
            unvaluedPositionCount: 1,
            unclassifiedKnownValueCents: "500",
            unclassifiedPositionCount: 1,
          },
        }),
      ),
    );
    render(<PersonalInvestmentStrategy />);

    expect(await screen.findByText("Distribuição por classe")).toBeTruthy();
    expect(screen.queryByText(/sem finalidade definida/)).toBeNull();
    expect(screen.queryByText("Cobertura dos valores")).toBeNull();
    expect(screen.queryByText(/Datas dos valores:/)).toBeNull();
    expect(screen.queryByText(/posição\(ões\) sem valor conhecido/)).toBeNull();
    expect(screen.queryByText(/sem classe identificada/)).toBeNull();
  });

  it("keeps a single older effective date beside the total without a separate alert", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        jsonResponse({
          ...baseData,
          valuationDates: ["2026-09-30"],
        }),
      ),
    );
    render(<PersonalInvestmentStrategy />);

    expect(
      await screen.findByText(/Valores efetivos em 30\/09\/2026/),
    ).toBeTruthy();
    expect(screen.queryByText("Cobertura dos valores")).toBeNull();
  });

  it("marks a single known date as incomplete when other positions lack dates", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        jsonResponse({
          ...baseData,
          valuationDates: ["2026-09-30"],
          valuationDatesComplete: false,
        }),
      ),
    );
    render(<PersonalInvestmentStrategy />);

    expect(await screen.findByText(/Data efetiva incompleta/)).toBeTruthy();
    expect(screen.queryByText(/Valores efetivos em 30\/09\/2026/)).toBeNull();
  });

  it("does not show ambiguous-position helper text above the strategy", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        jsonResponse({
          ...baseData,
          portfolioWealth: {
            ...baseData.portfolioWealth,
            unclassifiedKnownValueCents: "0",
            unclassifiedPositionCount: 1,
          },
        }),
      ),
    );
    render(<PersonalInvestmentStrategy />);

    expect(await screen.findByText("Distribuição por classe")).toBeTruthy();
    expect(
      screen.queryByText(/1 posição\(ões\) sem classe identificada/),
    ).toBeNull();
  });

  it("does not show a classification warning when all positions are classifiable", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        jsonResponse({
          ...baseData,
          valuationDates: ["2026-10-01", "2026-10-02"],
        }),
      ),
    );
    render(<PersonalInvestmentStrategy />);

    expect(await screen.findByText("Distribuição por classe")).toBeTruthy();
    expect(screen.queryByText(/Datas dos valores:/)).toBeNull();
    expect(screen.queryByText(/não têm classe identificada/)).toBeNull();
  });

  it("explains the empty state when the portfolio has no positions", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        jsonResponse({
          ...baseData,
          portfolioWealth: {
            ...baseData.portfolioWealth,
            knownValueCents: "0",
            positionCount: 0,
            classes: [],
          },
        }),
      ),
    );
    render(<PersonalInvestmentStrategy />);

    expect(
      await screen.findByText(
        "Nenhuma posição está disponível na carteira para analisar.",
      ),
    ).toBeTruthy();
  });

  it("saves a new composition through the editor and updates the saved state", async () => {
    const request = vi.fn((url: string, init?: RequestInit) => {
      if (url === "/api/analyses/portfolio-opportunities")
        return jsonResponse(opportunitiesResponse());
      if (init?.method === "POST")
        return jsonResponse({
          message: "Composição salva.",
          allocationPercentages: {
            fixed_income: 0,
            brazilian_equities: 30,
            international_etfs: 20,
            fiis: 50,
          },
        });
      return jsonResponse(baseData);
    });
    vi.stubGlobal("fetch", request);
    const user = userEvent.setup();
    render(<PersonalInvestmentStrategy />);
    await screen.findByText("Distribuição por classe");
    await user.click(screen.getByRole("button", { name: "Editar composição" }));
    for (const [label, value] of [
      ["Renda fixa planejada em porcentagem", "0"],
      ["Ações e BDRs planejada em porcentagem", "30"],
      ["ETFs internacionais planejada em porcentagem", "20"],
      ["Fundos imobiliários (FIIs) planejada em porcentagem", "50"],
    ]) {
      fireEvent.change(screen.getByRole("textbox", { name: label }), {
        target: { value },
      });
    }
    await user.click(screen.getByRole("button", { name: "Salvar composição" }));

    await waitFor(() =>
      expect(
        screen.queryByRole("textbox", {
          name: "Fundos imobiliários (FIIs) planejada em porcentagem",
        }),
      ).toBeNull(),
    );
    await user.click(screen.getByRole("button", { name: "Editar composição" }));
    expect(
      (
        screen.getByRole("textbox", {
          name: "Fundos imobiliários (FIIs) planejada em porcentagem",
        }) as HTMLInputElement
      ).value,
    ).toBe("50,00");
    expect(request).toHaveBeenLastCalledWith(
      "/api/portfolio/strategy",
      expect.objectContaining({ method: "POST" }),
    );
  });

  it("updates the page state after the user explicitly activates Strategy", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string, init?: RequestInit) => {
        if (url === "/api/analyses/portfolio-opportunities")
          return jsonResponse(opportunitiesResponse());
        if (init?.method === "POST")
          return jsonResponse({ allocationActive: true });
        return jsonResponse({
          ...baseData,
          savedAllocationPercentages: {
            fixed_income: 40,
            brazilian_equities: 30,
            international_etfs: 20,
            fiis: 10,
          },
        });
      }),
    );
    const user = userEvent.setup();
    render(<PersonalInvestmentStrategy />);
    await screen.findByText("Distribuição por classe");

    await user.click(
      screen.getByRole("button", {
        name: /Usar Estratégia no assistente/,
      }),
    );

    expect(
      await screen.findByText(/Usando esta composição para a carteira inteira/),
    ).toBeTruthy();
  });

  it("renders safe backend and fallback errors when loading fails", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(
          jsonResponse({ message: "A estratégia está indisponível." }, false),
        ),
    );
    render(<PersonalInvestmentStrategy />);
    expect(
      await screen.findByText("A estratégia está indisponível."),
    ).toBeTruthy();

    cleanup();
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse({}, false)));
    render(<PersonalInvestmentStrategy />);
    expect(
      await screen.findByText("Não foi possível carregar sua estratégia."),
    ).toBeTruthy();

    cleanup();
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue("offline"));
    render(<PersonalInvestmentStrategy />);
    expect(
      await screen.findByText("Não foi possível carregar sua estratégia."),
    ).toBeTruthy();
  });

  it("ignores a portfolio response after unmount", async () => {
    let resolve!: (value: unknown) => void;
    vi.stubGlobal(
      "fetch",
      vi.fn().mockReturnValue(
        new Promise((done) => {
          resolve = done;
        }),
      ),
    );
    const { unmount } = render(<PersonalInvestmentStrategy />);
    unmount();
    await act(async () => resolve(jsonResponse(baseData)));
  });

  it("ignores a loading error after unmount", async () => {
    let reject!: (reason: unknown) => void;
    vi.stubGlobal(
      "fetch",
      vi.fn().mockReturnValue(
        new Promise((_, fail) => {
          reject = fail;
        }),
      ),
    );
    const { unmount } = render(<PersonalInvestmentStrategy />);
    unmount();
    await act(async () => reject(new Error("offline")));
    await waitFor(() =>
      expect(
        screen.queryByText("Não foi possível abrir a estratégia"),
      ).toBeNull(),
    );
  });
});

it("keeps the draft and pauses projection if a background summary request fails", async () => {
  let shouldFail = false;
  vi.stubGlobal(
    "fetch",
    vi.fn((url: string) => {
      if (url === "/api/analyses/portfolio-opportunities")
        return jsonResponse(opportunitiesResponse());
      return shouldFail
        ? jsonResponse({ message: "temporário" }, false)
        : jsonResponse(baseData);
    }),
  );
  const user = userEvent.setup();
  render(<PersonalInvestmentStrategy />);
  await user.click(
    await screen.findByRole("button", { name: "Editar composição" }),
  );
  const field = screen.getByRole<HTMLInputElement>("textbox", {
    name: "Renda fixa planejada em porcentagem",
  });
  fireEvent.change(field, { target: { value: "37" } });
  shouldFail = true;
  await act(async () => window.dispatchEvent(new Event("portfolio:updated")));
  const dialog = within(screen.getByRole("dialog"));
  expect(
    await dialog.findByText(
      "A carteira não foi atualizada. Sua edição foi mantida.",
    ),
  ).toBeTruthy();
  expect(field.value).toBe("37");
  const simulateButton = screen.getByText("Simular aporte").closest("button")!;
  expect(simulateButton.disabled).toBe(true);
  fireEvent.submit(simulateButton.form!);
  expect(
    vi
      .mocked(fetch)
      .mock.calls.some(([url]) => String(url).endsWith("/contribution")),
  ).toBe(false);
  shouldFail = false;
  await user.click(dialog.getByRole("button", { name: "Tentar novamente" }));
  await waitFor(() =>
    expect(
      dialog.queryByText(
        "A carteira não foi atualizada. Sua edição foi mantida.",
      ),
    ).toBeNull(),
  );
  expect(field.value).toBe("37");
  await user.keyboard("{Escape}");
  shouldFail = true;
  await act(async () => window.dispatchEvent(new Event("portfolio:updated")));
  expect(await screen.findByText("A carteira não foi atualizada")).toBeTruthy();
  shouldFail = false;
  await user.click(screen.getByRole("button", { name: "Tentar novamente" }));
  await waitFor(() =>
    expect(screen.queryByText("A carteira não foi atualizada")).toBeNull(),
  );
});
