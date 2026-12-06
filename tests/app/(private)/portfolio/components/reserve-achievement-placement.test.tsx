// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { PortfolioObjectives } from "@/app/(private)/portfolio/_components/portfolio-objectives";
import { QueryClientWrapper } from "../../../../utils/query-client-wrapper";

const mock = vi.hoisted(() => ({
  own: vi.fn(),
  support: vi.fn(),
  achievements: vi.fn(),
}));
vi.mock("@/components/app-shell", () => ({
  useShellAuthenticatedUserId: mock.own,
  useAdminSupportView: mock.support,
}));
vi.mock("@/components/achievements/achievement-host", () => ({
  useAchievementExperience: mock.achievements,
  notifyAchievementsUpdated: vi.fn(),
}));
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

it.each([
  { owner: "fictitious-owner", support: false, achievements: {}, shown: true },
  { owner: undefined, support: false, achievements: {}, shown: false },
  { owner: "fictitious-owner", support: true, achievements: {}, shown: false },
  {
    owner: "fictitious-owner",
    support: false,
    achievements: null,
    shown: false,
  },
])(
  "only shows the check in the account's own enabled reserve detail: %j",
  async ({ owner, support, achievements, shown }) => {
    mock.own.mockReturnValue(owner);
    mock.support.mockReturnValue(support);
    mock.achievements.mockReturnValue(achievements);
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(Response.json({ objectives: [reserve] })),
    );
    render(
      <PortfolioObjectives
        navigation={{ open: true, objectiveId: "reserve", screen: null }}
      />,
      { wrapper: QueryClientWrapper },
    );
    await screen.findByText("Detalhes do objetivo fictício");
    expect(
      !!screen.queryByRole("button", { name: "Verificar Farol da Reserva" }),
    ).toBe(shown);
  },
);
