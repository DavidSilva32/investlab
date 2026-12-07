// @vitest-environment jsdom
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { QueryClientWrapper } from "../../utils/query-client-wrapper";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import DashboardPage from "@/app/(private)/dashboard/page";
import { ShellUserProvider } from "@/components/app-shell";
import { notifyAchievementEvidenceUpdated } from "@/components/achievements/use-automatic-achievement-evaluation";
import {
  evaluateRecordedWealthMilestones,
  type WealthCode,
  type WealthObservation,
} from "@/lib/wealth-milestone-evidence";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/dashboard",
}));
vi.mock("@/app/(private)/_components/dashboard-client", () => ({
  DashboardClient: () => <p>Visão da conta fictícia</p>,
}));
vi.mock("@/components/achievements/celebration-stage", () => ({
  CelebrationStage: ({
    achievement,
    onDismiss,
  }: {
    achievement: string;
    onDismiss: () => void;
  }) => (
    <div>
      <p role="status">Cena: {achievement}</p>
      <button onClick={onDismiss}>Fechar cena</button>
    </div>
  ),
}));

const owner = "fictional-wealth-dashboard-owner";
const observation: WealthObservation = {
  owner,
  coverage: "verified-recorded",
  observationId: "2026-11-full-fixture",
  scopeVersion: "synthetic-bank-and-b3-reviewed",
  referenceDate: "2026-12-01",
  displayedValueCents: 8_000_000n,
  expectedPositions: 2,
  positions: [
    {
      id: "synthetic-reviewed-position",
      valuation: "B3_IMPORTED",
      valueCents: 6_000_000n,
      valuationDate: "2026-11-30",
    },
    {
      id: "synthetic-manually-recorded-position",
      valuation: "MANUAL_REPORTED",
      valueCents: 2_000_000n,
      valuationDate: "2026-12-01",
    },
  ],
};
const profile = {
  id: owner,
  name: "Titular fictício",
  email: "fixture@example.test",
  role: "USER" as const,
};

afterEach(() => {
  cleanup();
  sessionStorage.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it.each(["verified", "missing value"] as const)(
  "checks on normal Dashboard entry, with no manual CTA (%s)",
  async (state) => {
    vi.spyOn(document, "hasFocus").mockReturnValue(true);
    const savedBadges: WealthCode[] = [];
    const scenes: WealthCode[] = [];
    const pending: WealthCode[] = [];

    const request = vi.fn(async (input: string, init?: RequestInit) => {
      if (input === "/api/portfolio/achievements/evaluate") {
        expect(init?.headers).toEqual({ "x-portfolio-expected-owner": owner });
        expect(init?.body).toBeUndefined();
        const awards = evaluateRecordedWealthMilestones({
          owner,
          current: {
            ...observation,
            ...(state === "verified" ? {} : { displayedValueCents: null }),
          },
          evaluatedOn: "2026-12-06",
          previous: null,
          earned: savedBadges,
        });
        savedBadges.push(...awards.map(({ code }) => code));
        pending.push(...awards.map(({ code }) => code).reverse());
        return Response.json({ earned: awards.length > 0 });
      }
      if (input === "/api/portfolio/achievements" && init?.method === "POST") {
        const achievement = pending.shift() ?? null;
        if (achievement) scenes.push(achievement);
        return Response.json({ achievement, morePending: pending.length > 0 });
      }
      return Response.json({
        earned: false,
        pending: pending.length > 0,
        frameEnabled: false,
      });
    });
    vi.stubGlobal("fetch", request);
    const count = () =>
      request.mock.calls.filter(
        ([path]) => path === "/api/portfolio/achievements/evaluate",
      ).length;
    const dashboard = await DashboardPage({
      searchParams: Promise.resolve({}),
    });
    function shell(page: ReactNode) {
      return (
        <ShellUserProvider user={profile} achievementsEnabled>
          {page}
        </ShellUserProvider>
      );
    }

    const view = render(shell(<div key="first-page">{dashboard}</div>), {
      wrapper: QueryClientWrapper,
    });
    expect(screen.getByText("Visão da conta fictícia")).toBeTruthy();
    await waitFor(() => expect(count()).toBe(1));
    expect(
      screen.queryByRole("button", { name: /Verificar Farol/i }),
    ).toBeNull();
    if (state === "verified") {
      await screen.findByText("Cena: wealth-50000");
      expect(savedBadges).toEqual(["wealth-10000", "wealth-50000"]);
      expect(scenes).toEqual(["wealth-50000"]);
      await userEvent.click(
        screen.getByRole("button", { name: "Fechar cena" }),
      );
      await screen.findByText("Cena: wealth-10000", {}, { timeout: 2500 });
      expect(scenes).toEqual(["wealth-50000", "wealth-10000"]);
      await userEvent.click(
        screen.getByRole("button", { name: "Fechar cena" }),
      );
    } else {
      expect(savedBadges).toEqual([]);
      expect(scenes).toEqual([]);
    }

    // A private route change remounts the page host, not the login layout.
    view.rerender(shell(<div key="second-page">{dashboard}</div>));
    await act(async () => window.dispatchEvent(new Event("focus")));
    expect(count()).toBe(1);
    await act(async () => notifyAchievementEvidenceUpdated());
    await waitFor(() => expect(count()).toBe(2));
    expect(scenes).toEqual(
      state === "verified" ? ["wealth-50000", "wealth-10000"] : [],
    );
    expect(screen.queryByText("Cena: wealth-100000")).toBeNull();
  },
);
