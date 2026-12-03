// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ReserveYieldSimulator } from "@/app/(private)/_components/reserve-yield-simulator";

describe("ReserveYieldSimulator", () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("explains why a balance is required without offering a fake result", () => {
    render(<ReserveYieldSimulator hasBalance={false} />);
    const summary = screen.getByText("Simular rendimento da reserva");
    fireEvent.click(summary);
    expect(screen.getByText(/Informe o saldo da reserva/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Simular" })).toBeNull();
  });

  it("prefills the default and rejects invalid edits without silently substituting", () => {
    const request = vi.fn();
    vi.stubGlobal("fetch", request);
    render(<ReserveYieldSimulator hasBalance />);
    fireEvent.click(screen.getByText("Simular rendimento da reserva"));
    const field = screen.getByLabelText(
      "Percentual do CDI",
    ) as HTMLInputElement;
    const submit = screen.getByRole("button", { name: "Simular" });
    expect(field.value).toBe("100");
    for (const rate of ["", "1e2", "0", "1001"]) {
      fireEvent.change(field, { target: { value: rate } });
      fireEvent.click(submit);
      expect(screen.getByRole("alert").textContent).toContain("maior que 0");
    }
    expect(request).not.toHaveBeenCalled();
  });

  it("uses the default only when the displayed rate has not been edited", async () => {
    const request = vi
      .fn()
      .mockResolvedValue(Response.json({ message: "Simulação padrão" }));
    vi.stubGlobal("fetch", request);
    render(<ReserveYieldSimulator hasBalance />);
    fireEvent.click(screen.getByText("Simular rendimento da reserva"));
    expect(request).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Simular" }));
    expect(await screen.findByText("Simulação padrão")).toBeTruthy();
    expect(request).toHaveBeenCalledWith(
      "/api/portfolio/chat/query",
      expect.objectContaining({
        body: JSON.stringify({ intent: "reserve-yield" }),
      }),
    );
  });

  it("queries only on submit, preserves the decimal and clears stale results when editing", async () => {
    const message =
      "Por dia útil: R$ 4,30 brutos.\nProjeção para o mês inteiro: R$ 91,20 brutos.";
    const request = vi.fn().mockResolvedValue(Response.json({ message }));
    vi.stubGlobal("fetch", request);
    render(<ReserveYieldSimulator hasBalance />);
    fireEvent.click(screen.getByText("Simular rendimento da reserva"));
    const field = screen.getByLabelText(
      "Percentual do CDI",
    ) as HTMLInputElement;
    fireEvent.change(field, { target: { value: " 105,5 " } });
    fireEvent.click(screen.getByRole("button", { name: "Simular" }));
    expect(field.disabled).toBe(true);
    expect(screen.getByRole("button", { name: "Calculando…" })).toBeTruthy();
    expect(request).toHaveBeenCalledWith(
      "/api/portfolio/chat/query",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ intent: "reserve-yield", cdiPercentage: 105.5 }),
      }),
    );
    const answer = await screen.findByRole("status");
    expect(answer.textContent).toBe(message);
    fireEvent.change(field, { target: { value: "110" } });
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("shows the projected amount as a metric when the response includes structured data", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        Response.json({
          message: "Texto de compatibilidade",
          reserveYield: {
            month: "2026-12",
            dailyGrossCents: "505",
            monthProjectionGrossCents: "11169",
            monthObservedRateScenarioGrossCents: null,
            projectionUsesOnlyLatestRate: true,
            projectedMonthCount: 22,
            balanceCents: "1000000",
            balanceDate: "2026-11-30",
            cdiPercentage: 101,
            latestCdiDate: "2026-12-01",
            latestDailyRatePercent: "0.05",
          },
        }),
      ),
    );
    render(<ReserveYieldSimulator hasBalance />);
    fireEvent.click(screen.getByText("Simular rendimento da reserva"));
    fireEvent.change(screen.getByLabelText("Percentual do CDI"), {
      target: { value: "101" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Simular" }));
    expect(await screen.findByText("Projeção do mês")).toBeTruthy();
    expect(screen.getByText(/111,69/)).toBeTruthy();
    expect(screen.queryByText("Texto de compatibilidade")).toBeNull();
  });

  it("shows a retryable error without a fabricated result", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
    render(<ReserveYieldSimulator hasBalance />);
    fireEvent.click(screen.getByText("Simular rendimento da reserva"));
    fireEvent.change(screen.getByLabelText("Percentual do CDI"), {
      target: { value: "100" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Simular" }));
    const error = await screen.findByRole("alert");
    expect(error.textContent).toContain("Tente novamente");
    expect(screen.queryByRole("status")).toBeNull();
    await waitFor(() =>
      expect(
        (screen.getByRole("button", { name: "Simular" }) as HTMLButtonElement)
          .disabled,
      ).toBe(false),
    );
  });
});
