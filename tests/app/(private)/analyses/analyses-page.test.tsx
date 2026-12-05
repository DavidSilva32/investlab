/** @vitest-environment jsdom */
import { cleanup, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { AuthUser } from "@/infrastructure/auth/auth";
import { getAuthenticatedUser } from "@/infrastructure/auth/authorization";
import AnalysesPage from "@/app/(private)/analyses/page";

afterEach(cleanup);
vi.mock("@/infrastructure/auth/authorization", () => ({
  getAuthenticatedUser: vi.fn(async () => ({ id: "account-fixture" })),
}));

vi.mock("@/components/app-shell", () => ({
  AppShell: ({ title, children }: { title: string; children: ReactNode }) => (
    <main>
      <h1>{title}</h1>
      {children}
    </main>
  ),
}));
vi.mock("@/app/(private)/analyses/_components/analyses-tabs", () => ({
  AnalysesTabs: ({
    initialTicker,
    recentTickerScope,
  }: {
    initialTicker?: string;
    recentTickerScope?: string;
  }) => (
    <section data-scope={recentTickerScope}>
      Tabs {initialTicker ?? "portfolio"}
    </section>
  ),
}));

describe("AnalysesPage", () => {
  it("opens the analysis search without selecting a default ticker", async () => {
    const page = await AnalysesPage({ searchParams: Promise.resolve({}) });
    render(page);
    expect(screen.getByRole("heading", { name: "Análises" })).toBeTruthy();
    expect(screen.getByText("Tabs portfolio")).toBeTruthy();
  });
  it("preserves individual analysis by ticker query", async () => {
    const page = await AnalysesPage({
      searchParams: Promise.resolve({ ticker: "petr4" }),
    });
    render(page);
    expect(screen.getByRole("heading", { name: "Análises" })).toBeTruthy();
    expect(screen.getByText("Tabs PETR4")).toBeTruthy();
  });
  it("does not pass an invalid ticker to the individual analysis", async () => {
    const page = await AnalysesPage({
      searchParams: Promise.resolve({ ticker: "not-a-ticker" }),
    });
    render(page);
    expect(screen.getByText("Tabs portfolio")).toBeTruthy();
  });
  it("derives history scope from the real session, not URL input, and changes it for a different account", async () => {
    const input = {
      searchParams: Promise.resolve({ ticker: "petr4", userId: "ignored" }),
    };
    const first = await AnalysesPage(input);
    const view = render(first);
    const scope = screen.getByText("Tabs PETR4").getAttribute("data-scope");
    expect(scope).toMatch(/^[a-f0-9]{64}$/);
    const same = await AnalysesPage(input);
    view.rerender(same);
    expect(screen.getByText("Tabs PETR4").getAttribute("data-scope")).toBe(
      scope,
    );

    vi.mocked(getAuthenticatedUser).mockResolvedValueOnce({
      id: "other-account",
    } as AuthUser);
    view.rerender(await AnalysesPage(input));
    expect(screen.getByText("Tabs PETR4").getAttribute("data-scope")).not.toBe(
      scope,
    );

    vi.mocked(getAuthenticatedUser).mockResolvedValueOnce(null);
    view.rerender(await AnalysesPage(input));
    expect(
      screen.getByText("Tabs PETR4").getAttribute("data-scope"),
    ).toBeNull();
  });
});
