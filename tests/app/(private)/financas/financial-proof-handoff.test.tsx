// @vitest-environment jsdom
import type { ComponentProps } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { FinancialAccountReconciliation } from "@/app/(private)/financas/_components/financial-account-reconciliation";
import type { FinancialStatementImportDialog } from "@/app/(private)/financas/_components/financial-statement-import-dialog";
import { FinancialOverview } from "@/app/(private)/financas/_components/financial-overview";

type BankProps = ComponentProps<typeof FinancialAccountReconciliation>;
type ImportProps = ComponentProps<typeof FinancialStatementImportDialog>;
const scope = vi.hoisted(() => ({
  owner: "fiction-owner",
  bank: undefined as BankProps | undefined,
  importer: undefined as ImportProps | undefined,
  notify: vi.fn(),
}));
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams("mes=2026-10"),
  useRouter: () => ({ replace: vi.fn() }),
}));
vi.mock("@/components/app-shell", () => ({
  useAdminSupportView: () => false,
  useShellAuthenticatedUserId: () => scope.owner,
}));
vi.mock("@/components/achievements/achievement-host", () => ({
  useAchievementExperience: () => ({}),
  notifyAchievementsUpdated: scope.notify,
}));
vi.mock(
  "@/app/(private)/financas/_components/financial-account-reconciliation",
  () => ({
    FinancialAccountReconciliation: (props: BankProps) => {
      scope.bank = props;
      return null;
    },
  }),
);
vi.mock(
  "@/app/(private)/financas/_components/financial-statement-import-dialog",
  () => ({
    FinancialStatementImportDialog: (props: ImportProps) => {
      scope.importer = props;
      return props.open && props.onOpenReconciliation ? (
        <button
          type="button"
          onClick={() => {
            props.onOpenChange(false);
            props.onOpenReconciliation?.();
          }}
        >
          Conferir extratos
        </button>
      ) : null;
    },
  }),
);
vi.mock(
  "@/app/(private)/financas/_components/financial-category-budgets",
  () => ({ FinancialCategoryBudgets: () => null }),
);
vi.mock("@/app/(private)/_components/dashboard-bills-card", () => ({
  DashboardBillsCard: () => null,
}));
vi.mock("@/lib/api-client", () => ({
  ApiError: class extends Error {},
  apiRequest: vi.fn(async (url: string) => {
    if (url.startsWith("/api/finance-overview"))
      return {
        month: new URL(url, "http://localhost").searchParams.get("month"),
        entries: [],
        categories: [],
        history: { months: [] },
        summary: {
          completeness: "no_data",
          expectedBalance: null,
          expectedIncome: null,
          expectedExpenses: null,
          realizedIncome: null,
          realizedExpenses: null,
          recordedBalance: null,
          undatedRecurringRealizations: 0,
        },
        categoryBreakdown: { income: [], expenses: [] },
        categoryContributions: { income: [], expenses: [] },
      };
    if (url.startsWith("/api/portfolio/monthly-review"))
      return { status: "no_history", history: [], availablePeriods: [] };
    return {};
  }),
}));

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.clearAllMocks();
  scope.owner = "fiction-owner";
  scope.bank = scope.importer = undefined;
  window.history.replaceState(null, "", "/financas");
});

async function openStatementReview() {
  const existing = screen.queryByRole("button", { name: "Conferir extratos" });
  if (screen.queryByRole("dialog", { name: "Conferir extratos" })) return;
  if (!existing) {
    fireEvent.click(screen.getByRole("button", { name: "Importar extrato" }));
  }
  const disclosure = await screen.findByRole<HTMLButtonElement>("button", {
    name: "Conferir extratos",
  });
  await waitFor(() => expect(disclosure.disabled).toBe(false));
  fireEvent.click(disclosure);
  await waitFor(() => expect(scope.bank?.confirmation).toBeDefined());
}

async function page() {
  vi.setSystemTime(new Date("2026-12-06T19:00:00Z"));
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const root = render(
    <QueryClientProvider client={client}>
      <FinancialOverview />
    </QueryClientProvider>,
  );
  expect(
    screen.queryByRole("button", { name: "Conferir extratos" }),
  ).toBeNull();
  expect(scope.bank).toBeUndefined();
  await openStatementReview();
  return root;
}
const receipt = (month = "2026-10", account = "Conta fictícia") => ({
  month,
  account,
  file: new File(["fixture"], "arquivo.csv"),
  expiresAt: Date.now() + 1000,
});
const review = { month: "2026-10", entriesByMonth: {} };
const read = () => scope.bank?.confirmation?.importedStatement;

describe("same-session validated bank proof handoff", () => {
  it("retains only the imported section's period and releases the file on expiry, discard and confirmation", async () => {
    await page();
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const original = receipt();
    act(() => scope.importer?.onImported(original));
    expect(read()).toMatchObject(original);
    act(() => scope.bank?.confirmation?.onFirstConfirmed?.(" Outra conta "));
    expect(read()).toMatchObject(original);
    act(() => scope.bank?.confirmation?.onFirstConfirmed?.(" CONTA FICTÍCIA "));
    expect(read()).toBeNull();
    expect(scope.notify).toHaveBeenCalledTimes(2);

    act(() => scope.importer?.onImported(receipt("2026-09")));
    expect(read()).toBeNull();
    act(() => scope.importer?.onImported(original));
    act(() => vi.advanceTimersByTime(1000));
    expect(read()).toBeNull();

    act(() => scope.importer?.onImported(receipt()));
    expect(read()).not.toBeNull();
    act(() => scope.bank?.confirmation?.onDiscardImportedStatement?.());
    expect(read()).toBeNull();
  });

  it("sets only the selected account's retained receipt on navigation and never hands a different month off", async () => {
    await page();
    act(() => scope.bank?.confirmation?.onBankImport());
    expect(scope.importer?.open).toBe(true);
    expect(scope.importer?.keepReviewMonth).toBe(review.month);

    const old = receipt("2026-09");
    act(() => scope.importer?.onReview(review, old));
    act(() => scope.importer?.onOpenChange(false));
    await openStatementReview();
    expect(read()).toBeNull();
    act(() => scope.bank?.confirmation?.onFirstConfirmed?.(old.account));
    expect(read()).toBeNull();

    const fresh = receipt();
    act(() => scope.importer?.onReview(review, fresh));
    expect(read()).toMatchObject(fresh);
    act(() => scope.importer?.onReview(review));
    expect(scope.importer?.retainReviewStatement).toBe(true);
  });
});
