// @vitest-environment jsdom
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const { push, chime, stageGate } = vi.hoisted(() => ({
  push: vi.fn(),
  chime: { play: vi.fn(), stop: vi.fn(), prime: vi.fn(), dispose: vi.fn() },
  stageGate: { pending: undefined as Promise<void> | undefined },
}));
vi.mock("@/lib/achievement-chimes", () => ({
  createAchievementChimePlayer: () => chime,
}));
vi.mock(
  "@/components/achievements/use-automatic-achievement-evaluation",
  () => ({ useAutomaticAchievementEvaluation: vi.fn() }),
);
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
vi.mock("@/components/achievements/celebration-stage", async () => {
  await stageGate.pending;
  return {
    CelebrationStage: ({
      onDismiss,
      onReveal,
      onViewAchievements,
    }: {
      onDismiss: () => void;
      onReveal: () => void;
      onViewAchievements: () => void;
    }) => (
      <aside aria-label="Cena de teste">
        <button onClick={onReveal}>Revelar selo</button>
        <button onClick={onDismiss}>Fechar celebração</button>
        <button onClick={onViewAchievements}>Ver minhas conquistas</button>
      </aside>
    ),
  };
});

import {
  AchievementHost,
  notifyAchievementsUpdated,
  notifyReserveBalanceSaved,
  ReserveAchievement,
  useReserveAchievementFrame,
  useAchievementExperience,
} from "@/components/achievements/achievement-host";

import { EmergencyReserveSummary } from "@/app/(private)/_components/emergency-reserve-summary";
import { PortfolioObjectiveDetail } from "@/app/(private)/portfolio/_components/portfolio-objective-detail";

const status = (earned: boolean, pending: boolean, frameEnabled = false) =>
  Response.json({ earned, pending, frameEnabled });
const scene = (
  achievement: "reserve-lighthouse" | null = "reserve-lighthouse",
) => Response.json({ achievement });

function Frame() {
  return <p>Moldura: {useReserveAchievementFrame() ? "sim" : "não"}</p>;
}

let deliveryRef: { current: string | null };
let request: ReturnType<typeof vi.fn>;
let appFocused: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  sessionStorage.clear();
  localStorage.clear();
  chime.play.mockClear();
  chime.stop.mockClear();
  deliveryRef = { current: null };
  request = vi.fn();
  appFocused = vi.spyOn(document, "hasFocus").mockReturnValue(true);
  vi.stubGlobal("fetch", request);
  history.replaceState(null, "", "/");
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  push.mockReset();
});

function layout({
  enabled = true,
  mobileMenuOpen = false,
  reward = true,
  children,
}: {
  enabled?: boolean;
  mobileMenuOpen?: boolean;
  reward?: boolean;
  children?: React.ReactNode;
} = {}) {
  return (
    <AchievementHost
      accountId="fixture-account"
      enabled={enabled}
      mobileMenuOpen={mobileMenuOpen}
      deliveryRef={deliveryRef}
    >
      <main>
        {children}
        <Frame />
        {reward && <ReserveAchievement />}
      </main>
    </AchievementHost>
  );
}

function ExperienceProbe({
  onExperience,
}: {
  onExperience: (value: ReturnType<typeof useAchievementExperience>) => void;
}) {
  onExperience(useAchievementExperience());
  return null;
}

it("puts the earned frame on the real Dashboard reserve card, not the read-only example", async () => {
  request.mockImplementation(async () => status(true, false, true));
  render(
    layout({
      children: (
        <>
          <EmergencyReserveSummary />
          <EmergencyReserveSummary readOnly />
        </>
      ),
    }),
  );
  const titles = screen.getAllByRole("heading", {
    name: "Reserva de emergência",
  });
  await waitFor(() =>
    expect(
      titles[0]
        .closest("[data-reserve-frame]")
        ?.getAttribute("data-reserve-frame"),
    ).toBe("farol"),
  );
  expect(titles[1].closest("[data-reserve-frame]")).toBeNull();
});

it("ignores replay when an in-progress lazy scene loses its authenticated scope", async () => {
  let experience: ReturnType<typeof useAchievementExperience> = null;
  const probe = (
    <ExperienceProbe
      onExperience={(value) => {
        experience = value;
      }}
    />
  );
  let resolveStage!: () => void;
  stageGate.pending = new Promise((resolve) => {
    resolveStage = resolve;
  });
  request.mockImplementation(async () => status(false, false));
  const view = render(layout({ children: probe }));
  try {
    await act(async () => {
      const replay = experience!.replay("wealth-10000");
      expect(await experience!.replay("wealth-10000")).toBe(false);
      view.unmount();
      resolveStage();
      expect(await replay).toBe(false);
    });
    expect(screen.queryByLabelText("Cena de teste")).toBeNull();
    expect(chime.play).not.toHaveBeenCalled();
  } finally {
    resolveStage();
    stageGate.pending = undefined;
  }
});

it("keeps replay private, waits on overlays, and focuses the existing collection title", async () => {
  let experience: ReturnType<typeof useAchievementExperience> = null;
  const probe = (
    <ExperienceProbe
      onExperience={(value) => {
        experience = value;
      }}
    />
  );
  request.mockImplementation(async () => status(false, false));
  const view = render(layout({ children: probe, mobileMenuOpen: true }));
  const initial = () =>
    experience as unknown as NonNullable<
      ReturnType<typeof useAchievementExperience>
    >;
  expect(await initial().replay("wealth-10000")).toBe(false);
  view.rerender(
    layout({
      children: (
        <>
          {probe}
          <div role="dialog">Ocupado</div>
        </>
      ),
    }),
  );
  expect(await initial().replay("wealth-10000")).toBe(false);
  view.rerender(layout({ enabled: false, children: probe }));
  expect(experience).toBeNull();
  // The public context cannot replay a scene after disabling the host.
  expect(chime.play).not.toHaveBeenCalled();
  view.rerender(
    layout({
      children: (
        <>
          {probe}
          <h1 id="conquistas-title" tabIndex={-1}>
            Conquistas
          </h1>
        </>
      ),
    }),
  );
  await act(async () => {
    expect(await initial().replay("wealth-10000")).toBe(true);
  });
  const reveal = await screen.findByText("Revelar selo");
  expect(await initial().replay("wealth-10000")).toBe(false);
  fireEvent.click(reveal);
  expect(chime.play).toHaveBeenCalledExactlyOnceWith("wealth-10000");
  view.rerender(
    layout({
      children: (
        <>
          {probe}
          <h1 id="conquistas-title" tabIndex={-1}>
            Conquistas
          </h1>
          <div role="dialog">Ocupado</div>
        </>
      ),
    }),
  );
  await waitFor(() =>
    expect(screen.queryByRole("button", { name: "Revelar selo" })).toBeNull(),
  );
  fireEvent.click(reveal);
  expect(chime.play).toHaveBeenCalledTimes(1);
  view.rerender(
    layout({
      children: (
        <>
          {probe}
          <h1 id="conquistas-title" tabIndex={-1}>
            Conquistas
          </h1>
        </>
      ),
    }),
  );
  await userEvent.click(
    await screen.findByRole("button", { name: "Ver minhas conquistas" }),
  );
  expect(document.activeElement).toBe(
    screen.getByRole("heading", { name: "Conquistas" }),
  );
  expect(push).not.toHaveBeenCalled();
});

it("routes a replay to the collection when it is not already mounted", async () => {
  let replay:
    | NonNullable<ReturnType<typeof useAchievementExperience>>["replay"]
    | undefined;
  request.mockImplementation(async () => status(false, false));
  render(
    layout({
      children: (
        <ExperienceProbe
          onExperience={(value) => {
            replay = value?.replay;
          }}
        />
      ),
    }),
  );
  await act(async () => {
    expect(await replay!("wealth-10000")).toBe(true);
  });
  await userEvent.click(
    await screen.findByRole("button", { name: "Ver minhas conquistas" }),
  );
  expect(push).toHaveBeenCalledExactlyOnceWith("/conquistas");
});

it("does not contact the queue when the private shell says it is unavailable", async () => {
  render(layout({ enabled: false }));
  act(notifyAchievementsUpdated);
  expect(request).not.toHaveBeenCalled();
  expect(screen.queryByText("Farol da Reserva")).toBeNull();
});

it("waits for the full screen to be ready and dismisses without losing the badge", async () => {
  request.mockImplementation(async (_input, init) =>
    init.method ? scene() : status(true, true),
  );
  const user = userEvent.setup();
  const view = render(
    layout({ mobileMenuOpen: true, children: <p aria-busy="true">Dados</p> }),
  );
  await screen.findByText("Farol da Reserva");
  expect(request).toHaveBeenCalledTimes(1);
  view.rerender(
    layout({ children: <aside data-chat-open="true">Chat aberto</aside> }),
  );
  expect(
    screen.queryByRole("complementary", { name: "Cena de teste" }),
  ).toBeNull();
  view.rerender(layout({ children: <div role="alertdialog">Confirmar</div> }));
  expect(request).toHaveBeenCalledTimes(1);
  view.rerender(
    layout({ children: <span data-achievement-blocker="true">Salvando</span> }),
  );
  expect(request).toHaveBeenCalledTimes(1);
  view.rerender(
    layout({
      children: (
        <section
          aria-describedby="cookie-consent-description"
          aria-hidden="true"
        >
          <p id="cookie-consent-description">Escolha sobre cookies</p>
        </section>
      ),
    }),
  );
  expect(request).toHaveBeenCalledTimes(1);
  view.rerender(layout());
  await screen.findByRole("complementary", { name: "Cena de teste" });
  expect(request).toHaveBeenCalledTimes(2);
  await waitFor(() => expect(deliveryRef.current).toBeNull());
  view.rerender(layout({ children: <div role="dialog">Ajustar</div> }));
  await waitFor(() =>
    expect(
      screen.queryByRole("complementary", { name: "Cena de teste" }),
    ).toBeNull(),
  );
  fireEvent.click(screen.getByText("Fechar celebração"));
  view.rerender(layout());
  await user.click(
    await screen.findByRole("button", { name: "Fechar celebração" }),
  );
  expect(
    screen.queryByRole("complementary", { name: "Cena de teste" }),
  ).toBeNull();
  expect(screen.getByText("Farol da Reserva")).toBeTruthy();
  expect(request).toHaveBeenCalledTimes(2);
});

it("waits while a reserve form is dirty even when focus leaves, then releases after confirmation", async () => {
  appFocused.mockReturnValue(false);
  request.mockImplementation(async (_input, init) =>
    init.method ? scene() : status(true, true),
  );
  const user = userEvent.setup();
  render(
    layout({
      children: (
        <>
          <form data-achievement-reserve-form="true">
            <input aria-label="Saldo" />
          </form>
          <button>Fora do formulário</button>
        </>
      ),
    }),
  );
  const amount = screen.getByRole("textbox", { name: "Saldo" });
  appFocused.mockReturnValue(true);
  await user.type(amount, "123");
  expect(request).toHaveBeenCalledTimes(1);
  await user.click(screen.getByText("Fora do formulário"));
  expect(request).toHaveBeenCalledTimes(1);
  act(notifyAchievementsUpdated);
  expect(
    screen.queryByRole("complementary", { name: "Cena de teste" }),
  ).toBeNull();
  act(notifyReserveBalanceSaved);
  await screen.findByRole("complementary", { name: "Cena de teste" });
  expect(
    request.mock.calls.filter(([, init]) => init.method === "POST"),
  ).toHaveLength(1);
  expect(document.activeElement).toBe(screen.getByText("Fora do formulário"));
});

it("keeps the same token if a POST commits but its response is lost", async () => {
  let calls = 0;
  const claim = vi
    .fn()
    .mockRejectedValueOnce(new TypeError("Offline"))
    .mockResolvedValueOnce(scene());
  request.mockImplementation(async (_input, init) =>
    init.method ? claim(init.body) : status(true, calls++ === 0),
  );
  render(layout());
  await waitFor(() => expect(claim).toHaveBeenCalledTimes(1));
  expect(
    screen.queryByRole("complementary", { name: "Cena de teste" }),
  ).toBeNull();
  expect(deliveryRef.current).toBeTruthy();
  act(() => window.dispatchEvent(new Event("online")));
  await screen.findByRole("complementary", { name: "Cena de teste" });
  expect(claim).toHaveBeenCalledTimes(2);
  expect(claim.mock.calls[0]).toEqual(claim.mock.calls[1]);
  await waitFor(() => expect(deliveryRef.current).toBeNull());
});

it("does not show a duplicate if the server awarded another device's claim", async () => {
  request.mockImplementation(async (_input, init) =>
    init.method ? scene(null) : status(true, true),
  );
  render(layout());
  await waitFor(() => expect(request).toHaveBeenCalledTimes(2));
  await waitFor(() => expect(deliveryRef.current).toBeNull());
  expect(
    screen.queryByRole("complementary", { name: "Cena de teste" }),
  ).toBeNull();
  expect(screen.getByText("Farol da Reserva")).toBeTruthy();
});

it("the badge's frame opt-in uses the private resource and can be undone", async () => {
  request
    .mockResolvedValueOnce(status(true, false))
    .mockResolvedValueOnce(new Response(undefined, { status: 500 }))
    .mockResolvedValueOnce(new Response(undefined, { status: 204 }))
    .mockResolvedValueOnce(new Response(undefined, { status: 204 }));
  const user = userEvent.setup();
  render(layout());
  await user.click(await screen.findByText("Usar moldura"));
  expect((await screen.findByRole("alert")).textContent).toContain(
    "Não foi possível",
  );
  expect(screen.getByText("Moldura: não")).toBeTruthy();
  await user.click(screen.getByText("Usar moldura"));
  expect(await screen.findByText("Moldura: sim")).toBeTruthy();
  await user.click(screen.getByText("Remover moldura"));
  expect(await screen.findByText("Moldura: não")).toBeTruthy();
  expect(
    request.mock.calls.slice(1).map(([, init]) => JSON.parse(init.body)),
  ).toEqual([
    { frameEnabled: true },
    { frameEnabled: true },
    { frameEnabled: false },
  ]);
});

it("the celebration CTA focuses the existing badge and does not navigate away", async () => {
  request.mockImplementation(async (_input, init) =>
    init.method ? scene() : status(true, true),
  );
  render(layout());
  await userEvent.click(await screen.findByText("Ver minhas conquistas"));
  const reward = screen.getByRole("region", { name: "Farol da Reserva" });
  expect(reward).toBe(document.activeElement);
  expect(push).not.toHaveBeenCalled();
});

it("the celebration CTA links to the true reserve route and badge from another page", async () => {
  request.mockImplementation(async (_input, init) =>
    init.method ? scene() : status(true, true),
  );
  render(layout({ reward: false }));
  await userEvent.click(await screen.findByText("Ver minhas conquistas"));
  expect(push).toHaveBeenCalledWith(
    "/carteira?panel=objectives&objective=reserve#farol-da-reserva",
  );
});

it("focus instructions from the reserve deep link are consumed when its badge is ready", async () => {
  history.replaceState(
    null,
    "",
    "/carteira?panel=objectives&objective=reserve#farol-da-reserva",
  );
  request.mockResolvedValueOnce(status(true, false));
  render(layout());
  const reward = await screen.findByRole("region", {
    name: "Farol da Reserva",
  });
  await waitFor(() => expect(reward).toBe(document.activeElement));
  expect(location.hash).toBe("");
});

it("refreshes once when returning to a tab without claiming an unearned badge", async () => {
  request
    .mockResolvedValueOnce(new Response(undefined, { status: 503 }))
    .mockRejectedValueOnce(new TypeError("offline"))
    .mockResolvedValueOnce(status(false, false));
  render(layout());
  await waitFor(() => expect(request).toHaveBeenCalledTimes(1));
  fireEvent.focus(window);
  await waitFor(() => expect(request).toHaveBeenCalledTimes(2));
  act(notifyAchievementsUpdated);
  await waitFor(() => expect(request).toHaveBeenCalledTimes(3));
  expect(request.mock.calls.every(([, init]) => !init.method)).toBe(true);
  expect(screen.queryByRole("region", { name: "Farol da Reserva" })).toBeNull();
});

it("a reload recovers only this account's pending response token and removes it before the scene", async () => {
  const storageKey = "investlab:achievement-delivery:fixture-account";
  const key = "4cb90426-277e-458e-95ad-30d9e5dddc71";
  sessionStorage.setItem(storageKey, key);
  sessionStorage.setItem(
    "investlab:achievement-delivery:another-account",
    "not a token for this account",
  );
  const claim = vi.fn().mockResolvedValue(scene());
  request.mockImplementation(async (_input, init) =>
    init.method ? claim(init.body) : status(true, false),
  );
  render(layout());
  await screen.findByRole("complementary", { name: "Cena de teste" });
  expect(claim).toHaveBeenCalledWith(JSON.stringify({ deliveryKey: key }));
  expect(sessionStorage.getItem(storageKey)).toBeNull();
});

it("ignores malformed and inaccessible session storage and uses memory for retry", async () => {
  const storageKey = "investlab:achievement-delivery:fixture-account";
  sessionStorage.setItem(storageKey, "not-a-uuid");
  request.mockImplementation(async (_input, init) =>
    init.method ? scene() : status(false, false),
  );
  const view = render(layout());
  await waitFor(() => expect(request).toHaveBeenCalledTimes(1));
  expect(deliveryRef.current).toBeNull();
  view.unmount();
  const denied = () => {
    throw new DOMException("Disabled");
  };
  vi.spyOn(Storage.prototype, "getItem").mockImplementation(denied);
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(denied);
  vi.spyOn(Storage.prototype, "removeItem").mockImplementation(denied);
  request.mockImplementation(async (_input, init) =>
    init.method ? scene() : status(true, true),
  );
  render(layout());
  await screen.findByRole("complementary", { name: "Cena de teste" });
  expect(deliveryRef.current).toBeNull();
});

it("ignores hidden and unmounted edits and honors form reset", async () => {
  request.mockImplementation(async (_input, init) =>
    init.method ? scene() : status(true, true),
  );
  const { rerender } = render(
    layout({
      mobileMenuOpen: true,
      children: (
        <>
          <form aria-label="Remover">
            <input aria-label="Rascunho 1" />
          </form>
          <form aria-label="Ocultar">
            <input aria-label="Rascunho 2" />
          </form>
          <form aria-label="Redefinir">
            <input aria-label="Rascunho 3" />
          </form>
          <input aria-label="Sem formulário" />
        </>
      ),
    }),
  );
  const previous = (name: string) => screen.getByRole("textbox", { name });
  for (const label of [
    "Rascunho 1",
    "Rascunho 2",
    "Rascunho 3",
    "Sem formulário",
  ]) {
    fireEvent.input(previous(label), { target: { value: "edição" } });
  }
  fireEvent(document, new Event("input"));
  fireEvent(document, new Event("reset"));
  fireEvent.reset(screen.getByRole("form", { name: "Redefinir" }));
  rerender(
    layout({
      children: (
        <>
          {null}
          <form aria-label="Ocultar" hidden>
            <input aria-label="Rascunho 2" />
          </form>
          <form aria-label="Redefinir">
            <input aria-label="Rascunho 3" />
          </form>
          <input aria-label="Sem formulário" />
        </>
      ),
    }),
  );
  await screen.findByRole("complementary", { name: "Cena de teste" });
  expect(
    request.mock.calls.filter(([, init]) => init.method === "POST"),
  ).toHaveLength(1);
});

it("uses the native URL event to open the reserve from another Carteira subview", async () => {
  history.replaceState(null, "", "/carteira?view=movements");
  const popstate = vi.fn();
  window.addEventListener("popstate", popstate);
  request.mockImplementation(async (_input, init) =>
    init.method ? scene() : status(true, true),
  );
  render(layout({ reward: false }));
  await userEvent.click(await screen.findByText("Ver minhas conquistas"));
  expect(push).not.toHaveBeenCalled();
  expect(popstate).toHaveBeenCalledTimes(1);
  expect(location.search + location.hash).toBe(
    "?panel=objectives&objective=reserve#farol-da-reserva",
  );
  window.removeEventListener("popstate", popstate);
});

it("a stale GET or claim cannot render any badge after the private scope is lost", async () => {
  let deliver!: (data: Response) => void;
  const pendingResponse = new Promise<Response>((resolve) => {
    deliver = resolve;
  });
  request.mockReturnValue(pendingResponse);
  const view = render(layout());
  await waitFor(() => expect(request).toHaveBeenCalledTimes(1));
  view.rerender(layout({ enabled: false }));
  await act(async () => {
    deliver(status(true, true));
  });
  expect(screen.queryByText("Farol da Reserva")).toBeNull();

  request.mockReset();
  request.mockImplementation(async (_input, init) =>
    init.method
      ? new Promise<Response>((resolve) => {
          deliver = resolve;
        })
      : status(true, true),
  );
  view.rerender(layout());
  await waitFor(() => expect(request).toHaveBeenCalledTimes(2));
  view.rerender(layout({ enabled: false }));
  await act(async () => {
    deliver(scene());
  });
  expect(screen.queryByLabelText("Cena de teste")).toBeNull();
  expect(screen.queryByText("Farol da Reserva")).toBeNull();
});

it("a failed claim waits for the next wake and an aborted request does not restart on its own", async () => {
  let reject!: (error: Error) => void;
  const claim = vi
    .fn()
    .mockResolvedValueOnce(new Response(undefined, { status: 503 }))
    .mockImplementationOnce(
      () =>
        new Promise((_resolve, fail) => {
          reject = fail;
        }),
    );
  request.mockImplementation(async (_input, init) =>
    init.method ? claim() : status(true, true),
  );
  const view = render(layout());
  await waitFor(() => expect(claim).toHaveBeenCalledTimes(1));
  fireEvent.focus(window);
  await waitFor(() => expect(claim).toHaveBeenCalledTimes(2));
  view.rerender(layout({ enabled: false }));
  await act(async () => {
    reject(new TypeError("aborted"));
  });
  expect(claim).toHaveBeenCalledTimes(2);
  expect(screen.queryByLabelText("Cena de teste")).toBeNull();
});

it("rechecks eligibility after the next frame and before dispatching the claim", async () => {
  request.mockImplementation(async (_input, init) =>
    init.method ? scene() : status(true, true),
  );
  let beforeClaim!: FrameRequestCallback;
  const raf = vi
    .spyOn(window, "requestAnimationFrame")
    .mockImplementation((callback) => {
      beforeClaim = callback;
      return 254;
    });
  render(layout());
  await waitFor(() => expect(raf).toHaveBeenCalled());
  appFocused.mockReturnValue(false);
  await act(async () => {
    beforeClaim(0);
  });
  expect(request).toHaveBeenCalledTimes(1);
  expect(screen.queryByLabelText("Cena de teste")).toBeNull();
});

it("ignores a successful frame response after the owner session is disabled", async () => {
  let reply!: (response: Response) => void;
  request.mockImplementation(async (_input, init) =>
    init.method === "PATCH"
      ? new Promise<Response>((resolve) => {
          reply = resolve;
        })
      : status(true, false),
  );
  const view = render(layout());
  await userEvent.click(await screen.findByText("Usar moldura"));
  view.rerender(layout({ enabled: false }));
  await act(async () => {
    reply(new Response(undefined, { status: 204 }));
  });
  expect(screen.queryByRole("region", { name: "Farol da Reserva" })).toBeNull();
});

it("an enabled visual reward decorates only the reserve detail card", async () => {
  request.mockResolvedValueOnce(status(true, false, true));
  const syntheticObjective = {
    id: "synthetic-objective",
    kind: "RESERVE",
    name: "Reserva de teste",
    targetAmount: null,
    monthlyPlannedAmount: null,
    currentValue: null,
    remainingAmount: null,
    progressPercent: null,
  };
  const view = render(
    layout({
      reward: false,
      children: (
        <PortfolioObjectiveDetail
          objective={syntheticObjective}
          onEdit={vi.fn()}
          onConfigureReserve={vi.fn()}
        />
      ),
    }),
  );
  await screen.findByRole("region", { name: "Farol da Reserva" });
  expect(
    screen
      .getByText("Reserva de teste")
      .closest('[data-reserve-frame="farol"]'),
  ).toBeTruthy();
  view.rerender(
    layout({
      reward: false,
      children: (
        <PortfolioObjectiveDetail
          objective={{ ...syntheticObjective, kind: "CUSTOM" }}
          onEdit={vi.fn()}
          onConfigureReserve={vi.fn()}
        />
      ),
    }),
  );
  expect(
    screen
      .getByText("Reserva de teste")
      .closest('[data-reserve-frame="farol"]'),
  ).toBeNull();
  expect(screen.queryByRole("region", { name: "Farol da Reserva" })).toBeNull();
});

it("ignores a completed balance form after navigation removed that form", async () => {
  request.mockImplementation(async () => status(false, false));
  render(layout());
  await waitFor(() => expect(request).toHaveBeenCalledTimes(1));
  act(notifyReserveBalanceSaved);
  expect(request).toHaveBeenCalledTimes(1);
  expect(
    screen.queryByRole("complementary", { name: "Cena de teste" }),
  ).toBeNull();
});

it("continues from a Farol scene to a different waiting wealth scene without a focus or route change", async () => {
  const claims: string[] = [];
  request.mockImplementation(async (_input, init) => {
    if (init.method !== "POST") return status(true, true);
    claims.push(JSON.parse(init.body).deliveryKey);
    return claims.length === 1
      ? Response.json({ achievement: "reserve-lighthouse", morePending: true })
      : Response.json({ achievement: "wealth-50000" });
  });
  render(layout());
  const close = await screen.findByRole("button", {
    name: "Fechar celebração",
  });
  expect(claims).toHaveLength(1);
  await userEvent.click(close);
  expect(claims).toHaveLength(1);
  await waitFor(() => expect(claims).toHaveLength(2), { timeout: 2500 });
  const second = await screen.findByRole("button", {
    name: "Fechar celebração",
  });
  expect(claims[0]).not.toBe(claims[1]);
  await userEvent.click(second);
  expect(request.mock.calls.filter(([, init]) => !init.method)).toHaveLength(1);
  expect(claims).toHaveLength(2);
});
