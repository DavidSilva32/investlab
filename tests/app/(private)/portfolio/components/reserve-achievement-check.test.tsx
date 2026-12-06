// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import { ReserveAchievementCheck } from "@/app/(private)/portfolio/_components/reserve-achievement-check";

const mock = vi.hoisted(() => ({ notify: vi.fn(), request: vi.fn() }));
vi.mock("@/components/achievements/achievement-host", () => ({
  notifyAchievementsUpdated: mock.notify,
}));
vi.mock("@/lib/api-client", () => ({ apiRequest: mock.request }));
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

it("only checks on demand and notifies the queue only after a confirmed award", async () => {
  const user = userEvent.setup();
  mock.request
    .mockResolvedValueOnce({ status: "expenses-unverified" })
    .mockResolvedValueOnce({ status: "earned" });
  render(<ReserveAchievementCheck owner="active" />);
  expect(mock.request).not.toHaveBeenCalled();
  const button = screen.getByRole("button", {
    name: "Verificar Farol da Reserva",
  });
  await user.click(button);
  expect(await screen.findByText(/Confira as despesas/)).toBeTruthy();
  expect(mock.request).toHaveBeenCalledWith(
    "/api/portfolio/achievements/reserve",
    { method: "POST", headers: { "x-portfolio-expected-owner": "active" } },
    "Não foi possível verificar o Farol agora.",
  );
  expect(mock.notify).not.toHaveBeenCalled();
  await user.click(button);
  expect(await screen.findByText("Farol da Reserva conquistado.")).toBeTruthy();
  expect(mock.notify).toHaveBeenCalledTimes(1);
});

it("shows progress and reports a private retryable failure without a celebration", async () => {
  const user = userEvent.setup();
  let reject!: (error: Error) => void;
  mock.request.mockImplementation(
    () =>
      new Promise((_resolve, fail) => {
        reject = fail;
      }),
  );
  render(<ReserveAchievementCheck owner="active" />);
  await user.click(
    screen.getByRole("button", { name: "Verificar Farol da Reserva" }),
  );
  expect(
    (screen.getByRole("button", { name: "Verificando…" }) as HTMLButtonElement)
      .disabled,
  ).toBe(true);
  reject(new Error("internal"));
  expect(
    await screen.findByText("Não foi possível verificar o Farol agora."),
  ).toBeTruthy();
  expect(mock.notify).not.toHaveBeenCalled();
});
