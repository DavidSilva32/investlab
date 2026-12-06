// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  act,
  cleanup,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import { notifyAchievementsUpdated } from "@/components/achievements/achievement-host";
import { PortfolioSourceEvidencePanel } from "@/app/(private)/portfolio/_components/portfolio-source-evidence";
import type { PortfolioPosition } from "@/app/(private)/portfolio/_components/portfolio-overview";

vi.mock("@/components/achievements/achievement-host", () => ({
  notifyAchievementsUpdated: vi.fn(),
}));

afterEach(() => {
  vi.clearAllMocks();
  cleanup();
  vi.unstubAllGlobals();
});
const date = "2026-11-30";
const position = (
  overrides: Partial<PortfolioPosition>,
): PortfolioPosition => ({
  id: "fiction",
  product: "Fundo fictício",
  assetCode: null,
  institution: null,
  indexer: null,
  issuedAt: null,
  maturityAt: null,
  quantity: "1",
  totalValue: null,
  ...overrides,
});

it("shows source-specific issues and separates a current estimate from the historical file", async () => {
  const request = vi.fn().mockResolvedValue(
    Response.json({
      selectedPeriod: "2026-11",
      evidence: {
        b3: {
          referenceDate: date,
          positions: [
            { label: "FII FICTÍCIO", referenceDate: date, status: "no-value" },
          ],
        },
        manual: [
          {
            label: "MANUAL FICTÍCIO",
            referenceDate: date,
            conversionDate: "2026-11-29",
            status: "reported",
          },
        ],
      },
    }),
  );
  vi.stubGlobal("fetch", request);
  render(
    <QueryClientProvider client={new QueryClient()}>
      <PortfolioSourceEvidencePanel
        owner="owner-fiction"
        period="2026-11"
        valuationDate="2026-12-05"
        currentPositions={[
          position({
            id: "cdb",
            product: "CDB FICTÍCIO",
            canonicalValueSource: "CDB_ESTIMATE",
            estimatedThrough: "2026-12-04",
          }),
          position({ id: "unknown", product: "ATUAL SEM PREÇO" }),
        ]}
      />
    </QueryClientProvider>,
  );
  expect(request).not.toHaveBeenCalled();
  await userEvent.setup().click(
    screen.getByRole("button", {
      name: "Ver fontes e cobertura do fechamento",
    }),
  );
  expect(screen.getByText(/Cobertura não comprovada/)).toBeTruthy();
  const b3 = within(
    await screen.findByRole("region", { name: "Posições da B3" }),
  );
  expect(b3.getByText("FII FICTÍCIO")).toBeTruthy();
  expect(b3.getByText(/Sem valor em reais · 30\/11\/2026/)).toBeTruthy();
  expect(b3.queryByText("CDB FICTÍCIO")).toBeNull();
  const manual = within(
    screen.getByRole("region", { name: "Posições manuais" }),
  );
  expect(manual.getByText(/Câmbio de 29\/11\/2026/)).toBeTruthy();
  const current = within(
    screen.getByRole("region", { name: "Pendências na carteira atual" }),
  );
  expect(current.getByText("CDB FICTÍCIO")).toBeTruthy();
  expect(current.getByText(/Estimativa CDI · 04\/12\/2026/)).toBeTruthy();
  expect(current.getByText("ATUAL SEM PREÇO")).toBeTruthy();
  expect(request).toHaveBeenCalledWith(
    "/api/portfolio/monthly-review?period=2026-11&evidence=1",
    expect.objectContaining({
      headers: { "x-portfolio-expected-owner": "owner-fiction" },
    }),
  );
});

const reviewWithQualification = (qualification?: {
  status: "ready" | "confirmed" | "blocked";
  revision?: string;
}) =>
  Response.json({
    selectedPeriod: "2026-11",
    evidence: { b3: { referenceDate: date, positions: [] }, manual: [] },
    qualification,
  });

function renderAttestation(
  request: ReturnType<typeof vi.fn>,
  options?: { notes?: string[]; currentPositions?: PortfolioPosition[] },
) {
  vi.stubGlobal("fetch", request);
  const client = new QueryClient();
  render(
    <QueryClientProvider client={client}>
      <PortfolioSourceEvidencePanel
        owner="owner-fiction"
        period="2026-11"
        notes={options?.notes}
        currentPositions={options?.currentPositions ?? []}
      />
    </QueryClientProvider>,
  );
  return client;
}

async function openEvidence(user: ReturnType<typeof userEvent.setup>) {
  await user.click(
    screen.getByRole("button", {
      name: "Ver fontes e cobertura do fechamento",
    }),
  );
  await screen.findByRole("region", { name: "Posições da B3" });
}

const noOther = "Não conheço outras fontes para este fechamento";
const outside = "Há fontes fora do InvestLab";
const confirm = "Confirmar escopo deste fechamento";

it.each([
  undefined,
  { status: "blocked" as const },
  { status: "ready" as const },
])(
  "never offers attestation when qualification or revision is unavailable (%j)",
  async (qualification) => {
    const request = vi.fn(async () => reviewWithQualification(qualification));
    renderAttestation(request);
    await openEvidence(userEvent.setup());
    expect(screen.queryByRole("radio", { name: noOther })).toBeNull();
    expect(screen.queryByRole("button", { name: confirm })).toBeNull();
    expect(request).toHaveBeenCalledTimes(1);
  },
);

it.each([true, false])(
  "attests explicitly, keeps outside sources blocked, and only notifies newly earned achievements (%s)",
  async (earned) => {
    const revision = "sample-r1";
    let confirmed = false;
    const request = vi.fn(async (_: string, init?: RequestInit) => {
      if (init?.method === "POST") {
        confirmed = true;
        return Response.json({ status: "confirmed", earned });
      }
      return reviewWithQualification({
        status: confirmed ? "confirmed" : "ready",
        revision,
      });
    });
    renderAttestation(request);
    const user = userEvent.setup();
    await openEvidence(user);
    const button = screen.getByRole("button", {
      name: confirm,
    }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    await user.click(screen.getByRole("radio", { name: outside }));
    await user.click(button);
    expect(screen.getByText(/A confirmação fica indisponível/)).toBeTruthy();
    expect(request).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole("radio", { name: noOther }));
    expect(button.disabled).toBe(false);
    await user.click(button);
    expect(
      await screen.findByText("Escopo do fechamento confirmado para este mês."),
    ).toBeTruthy();
    expect(screen.queryByRole("button", { name: confirm })).toBeNull();
    expect(request).toHaveBeenCalledWith(
      "/api/portfolio/monthly-review",
      expect.objectContaining({
        method: "POST",
        headers: expect.objectContaining({
          "x-portfolio-expected-owner": "owner-fiction",
        }),
        body: JSON.stringify({
          period: "2026-11",
          revision,
          attestation: "none-known",
        }),
      }),
    );
    expect(
      request.mock.calls.filter(([, init]) => init?.method === "POST"),
    ).toHaveLength(1);
    expect(notifyAchievementsUpdated).toHaveBeenCalledTimes(earned ? 1 : 0);
  },
);

it("refreshes the stale revision and requires a fresh choice after a conflict", async () => {
  let revision = "sample-r1";
  const request = vi.fn(async (_: string, init?: RequestInit) => {
    if (init?.method === "POST") {
      revision = "sample-r2";
      return Response.json({ message: "Versão antiga" }, { status: 409 });
    }
    return reviewWithQualification({ status: "ready", revision });
  });
  renderAttestation(request);
  const user = userEvent.setup();
  await openEvidence(user);
  await user.click(screen.getByRole("radio", { name: noOther }));
  await user.click(screen.getByRole("button", { name: confirm }));
  expect(await screen.findByRole("alert")).toHaveProperty(
    "textContent",
    "O fechamento mudou. Revise as fontes antes de confirmar novamente.",
  );
  expect(
    (screen.getByRole("radio", { name: noOther }) as HTMLInputElement).checked,
  ).toBe(false);
  expect(
    (screen.getByRole("button", { name: confirm }) as HTMLButtonElement)
      .disabled,
  ).toBe(true);
  expect(
    request.mock.calls.filter(([, init]) => init?.method !== "POST"),
  ).toHaveLength(2);
  expect(notifyAchievementsUpdated).not.toHaveBeenCalled();
});

it("keeps the existing notes and source details after retrying an unavailable read", async () => {
  const request = vi
    .fn()
    .mockResolvedValueOnce(Response.json({}, { status: 503 }))
    .mockResolvedValueOnce(
      Response.json({
        selectedPeriod: "2026-11",
        evidence: {
          b3: { referenceDate: null, positions: [] },
          manual: [
            {
              label: "Sem data",
              referenceDate: null,
              method: "MTM",
              status: "date-missing",
            },
          ],
        },
        qualification: { status: "confirmed", revision: "done" },
      }),
    );
  renderAttestation(request, {
    notes: ["Observação existente."],
    currentPositions: [
      position({ canonicalValueSource: "B3_IMPORTED", totalValue: "100" }),
    ],
  });
  const user = userEvent.setup();
  await user.click(
    screen.getByRole("button", {
      name: "Ver fontes e cobertura do fechamento",
    }),
  );
  expect(screen.getByText("Observação existente.")).toBeTruthy();
  await user.click(
    await screen.findByRole("button", { name: "Tentar novamente" }),
  );
  expect(await screen.findByText("Sem arquivo B3 neste mês.")).toBeTruthy();
  expect(screen.getByText(/sem data · Marcação a mercado/)).toBeTruthy();
  expect(
    screen.getByText("Escopo do fechamento confirmado para este mês."),
  ).toBeTruthy();
  expect(
    screen.queryByRole("region", { name: "Pendências na carteira atual" }),
  ).toBeNull();
  expect(screen.queryByRole("button", { name: confirm })).toBeNull();
});

it.each([403, 503])(
  "fails closed without reporting a confirmation on HTTP %s",
  async (code) => {
    const request = vi.fn(async (_: string, init?: RequestInit) =>
      init?.method === "POST"
        ? Response.json({}, { status: code })
        : reviewWithQualification({ status: "ready", revision: "sample-r1" }),
    );
    renderAttestation(request);
    const user = userEvent.setup();
    await openEvidence(user);
    await user.click(screen.getByRole("radio", { name: noOther }));
    await user.click(screen.getByRole("button", { name: confirm }));
    expect(await screen.findByRole("alert")).toHaveProperty(
      "textContent",
      "Não foi possível confirmar o escopo agora.",
    );
    const radio = screen.getByRole("radio", {
      name: noOther,
    }) as HTMLInputElement;
    expect(radio.checked).toBe(code === 503);
    expect(
      request.mock.calls.filter(([, init]) => init?.method !== "POST"),
    ).toHaveLength(code === 403 ? 2 : 1);
    expect(notifyAchievementsUpdated).not.toHaveBeenCalled();
  },
);

it("does not process a success response lacking confirmed status", async () => {
  const request = vi.fn(async (_: string, init?: RequestInit) =>
    init?.method === "POST"
      ? Response.json({ status: "unknown", earned: true })
      : reviewWithQualification({ status: "ready", revision: "sample-r1" }),
  );
  renderAttestation(request);
  const user = userEvent.setup();
  await openEvidence(user);
  await user.click(screen.getByRole("radio", { name: noOther }));
  const button = screen.getByRole("button", {
    name: confirm,
  }) as HTMLButtonElement;
  await user.click(button);
  await waitFor(() => expect(button.disabled).toBe(false));
  expect(request).toHaveBeenCalledTimes(2);
  expect(
    screen.queryByText("Escopo do fechamento confirmado para este mês."),
  ).toBeNull();
  expect(notifyAchievementsUpdated).not.toHaveBeenCalled();
});

it("sends one concurrent click and does not overwrite a newer revision in the cache", async () => {
  let resolvePost!: (response: Response) => void;
  let revision = "sample-r1";
  const request = vi.fn(async (_: string, init?: RequestInit) =>
    init?.method === "POST"
      ? new Promise<Response>((resolve) => {
          resolvePost = resolve;
        })
      : reviewWithQualification({ status: "ready", revision }),
  );
  const client = renderAttestation(request);
  const user = userEvent.setup();
  await openEvidence(user);
  await user.click(screen.getByRole("radio", { name: noOther }));
  const button = screen.getByRole("button", {
    name: confirm,
  }) as HTMLButtonElement;
  act(() => {
    button.click();
    button.click();
  });
  await waitFor(() =>
    expect(
      request.mock.calls.filter(([, init]) => init?.method === "POST"),
    ).toHaveLength(1),
  );
  const next = await reviewWithQualification({
    status: "ready",
    revision: "sample-r2",
  }).json();
  await act(async () => {
    revision = "sample-r2";
    client.setQueryData(
      ["portfolio", "monthly-source-evidence", "owner-fiction", "2026-11"],
      next,
    );
    resolvePost(Response.json({ status: "confirmed", earned: false }));
  });
  await waitFor(() =>
    expect(
      request.mock.calls.filter(([, init]) => init?.method !== "POST"),
    ).toHaveLength(2),
  );
  expect(
    (screen.getByRole("radio", { name: noOther }) as HTMLInputElement).checked,
  ).toBe(false);
  expect(
    screen.queryByText("Escopo do fechamento confirmado para este mês."),
  ).toBeNull();
});
