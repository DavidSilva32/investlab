// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { MonthlyImportReview } from "@/app/(private)/financas/_components/monthly-import-review";
import { ImportReceipt } from "@/app/(private)/financas/recibo/import-receipt";
import ImportReceiptPage from "@/app/(private)/financas/recibo/page";
import { queryKeys } from "@/lib/query-keys";
const api = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api-client", () => ({ apiRequest: api }));
vi.mock("@/components/app-shell", () => ({
  AppShell: ({ children }: { children: ReactNode }) => <main>{children}</main>,
}));
const observedAt = "2026-11-03T12:00:00.000Z";
const change = {
  id: 1,
  source: "b3",
  observedAt,
  result: "arquivo-ficticio.xlsx",
};
afterEach(() => {
  cleanup();
  api.mockReset();
});
function open(element: ReactNode) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  render(<QueryClientProvider client={client}>{element}</QueryClientProvider>);
  return { user: userEvent.setup(), client };
}
it("shows an optional marker, then updated import links", async () => {
  api
    .mockResolvedValueOnce({ reviewedAt: null, changes: [] })
    .mockResolvedValueOnce({ reviewedAt: observedAt, changes: [] })
    .mockResolvedValueOnce({ reviewedAt: observedAt, changes: [change] });
  const { user, client } = open(
    <MonthlyImportReview month="2026-11" ownerScope="test" open />,
  );
  expect(screen.getByRole("status").textContent).toMatch(/Conferindo/);
  await screen.findByText(/ainda não tem/);
  await user.click(
    screen.getByRole("button", { name: "Marcar como revisado" }),
  );
  expect(await screen.findByText(/Nenhuma importação nova/)).toBeTruthy();
  await client.invalidateQueries({ queryKey: queryKeys.finances.all });
  expect(
    (await screen.findByRole("link", { name: "Ver resultado" })).getAttribute(
      "href",
    ),
  ).toBe("/financas/recibo?mes=2026-11&recibo=1");
});
it("distinguishes a failed read and a failed marker from an empty result", async () => {
  api
    .mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValueOnce({ reviewedAt: null, changes: [] })
    .mockRejectedValueOnce(new Error("offline"));
  const { user, client } = open(
    <MonthlyImportReview month="2026-11" ownerScope="test" open />,
  );
  await screen.findByText(/Não foi possível verificar/);
  await client.invalidateQueries({ queryKey: queryKeys.finances.all });
  await user.click(
    await screen.findByRole("button", { name: "Marcar como revisado" }),
  );
  await screen.findByText(/Não foi possível marcar/);
});
it("loads a scoped receipt from its URL in a new visit", async () => {
  api.mockResolvedValue(change);
  open(
    await ImportReceiptPage({
      searchParams: Promise.resolve({ mes: "2026-11", recibo: "1" }),
    }),
  );
  await screen.findByText("arquivo-ficticio.xlsx");
  expect(screen.getByRole("link").getAttribute("href")).toBe(
    "/financas?mes=2026-11",
  );
  expect(api.mock.calls[0][0]).toBe(
    "/api/finance-review/import-changes?month=2026-11&receipt=1",
  );
});
it("handles unknown and unlabeled receipts", async () => {
  api.mockRejectedValueOnce(new Error("not found"));
  open(<ImportReceipt />);
  await screen.findByRole("alert");
  cleanup();
  api.mockResolvedValueOnce({ ...change, source: "bank", result: null });
  open(<ImportReceipt month="2026-11" receipt="2" />);
  expect(screen.getByRole("status")).toBeTruthy();
  await screen.findByText("Banco");
});
