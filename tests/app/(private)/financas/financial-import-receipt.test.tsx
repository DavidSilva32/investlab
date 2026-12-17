// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { ImportReceipt } from "@/app/(private)/financas/recibo/import-receipt";
import ImportReceiptPage from "@/app/(private)/financas/recibo/page";
const api = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api-client", async (original) => ({
  ...(await original<typeof import("@/lib/api-client")>()),
  apiRequest: api,
}));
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
}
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
