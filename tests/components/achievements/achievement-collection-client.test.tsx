// @vitest-environment jsdom

import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { ComponentProps, ReactNode } from "react";
import AchievementsPage from "@/app/(private)/conquistas/page";
import { AchievementCollectionClient } from "@/components/achievements/achievement-collection-client";
import type { PrivateAchievementCollection } from "@/components/achievements/private-achievement-collection";

type CollectionProps = ComponentProps<typeof PrivateAchievementCollection>;

const mocks = vi.hoisted(() => ({
  experience: vi.fn(),
  shell: vi.fn(),
  capture: vi.fn(),
}));
vi.mock("@/components/app-shell", () => ({
  AppShell: ({ children, title }: { children: ReactNode; title: string }) => {
    mocks.shell(title);
    return <main>{children}</main>;
  },
}));
vi.mock("@/components/achievements/achievement-host", () => ({
  useAchievementExperience: mocks.experience,
}));
vi.mock(
  "@/components/achievements/private-achievement-collection",
  async (original) => {
    const real =
      await original<
        typeof import("@/components/achievements/private-achievement-collection")
      >();
    return {
      ...real,
      PrivateAchievementCollection: (props: CollectionProps) => {
        mocks.capture(props);
        return <real.PrivateAchievementCollection {...props} />;
      },
    };
  },
);

const fetcher = vi.fn();
const reserve = {
  code: "reserve-lighthouse",
  earnedAt: "2026-11-30T12:00:00Z",
  recognition: "first-verified",
};
const month = {
  code: "first-month-reviewed",
  earnedAt: "2026-12-04T12:00:00Z",
};

function experience() {
  return {
    replay: vi.fn().mockResolvedValue(true),
    setFrame: vi.fn().mockResolvedValue(undefined),
  };
}
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}
function lastReady() {
  const props = mocks.capture.mock.lastCall?.[0] as CollectionProps;
  if (props.state !== "ready") throw new Error("expected the ready collection");
  return props;
}
beforeEach(() => {
  vi.resetAllMocks();
  vi.stubGlobal("fetch", fetcher);
  mocks.experience.mockReturnValue(experience());
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("uses the private app shell and skips network when the experience is unavailable", () => {
  mocks.experience.mockReturnValue(null);
  render(<AchievementsPage />);
  expect(mocks.shell).toHaveBeenCalledWith("Conquistas");
  expect(screen.getByRole("main").textContent).toContain(
    "Conquistas indisponíveis nesta sessão.",
  );
  expect(fetcher).not.toHaveBeenCalled();
});

it("shows an HTTP error, retries without a cache, and distinguishes the resulting empty collection", async () => {
  const retry = deferred<Response>();
  fetcher
    .mockResolvedValueOnce(new Response(null, { status: 503 }))
    .mockReturnValueOnce(retry.promise);
  render(<AchievementCollectionClient />);
  expect((await screen.findByRole("alert")).textContent).toContain(
    "Não foi possível carregar",
  );
  await userEvent.click(
    screen.getByRole("button", { name: "Tentar novamente" }),
  );
  expect(screen.getByRole("status").textContent).toContain("Carregando");
  expect(fetcher).toHaveBeenCalledTimes(2);
  expect(fetcher).toHaveBeenLastCalledWith(
    "/api/portfolio/achievements/collection",
    { cache: "no-store", signal: expect.any(AbortSignal) },
  );
  await act(async () => retry.resolve(Response.json({ items: [] })));
  expect(screen.getByText("Nenhuma conquista ainda")).toBeTruthy();
});

it.each(["success", "failure"] as const)(
  "ignores late %s after the session leaves",
  async (outcome) => {
    const response = deferred<Response>();
    fetcher.mockReturnValue(response.promise);
    const view = render(<AchievementCollectionClient />);
    const signal = fetcher.mock.calls[0][1].signal as AbortSignal;
    mocks.experience.mockReturnValue(null);
    view.rerender(<AchievementCollectionClient />);
    expect(signal.aborted).toBe(true);
    await act(async () => {
      if (outcome === "success")
        response.resolve(Response.json({ items: [reserve] }));
      else response.reject(new Error("aborted"));
    });
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.queryByText("Farol da Reserva")).toBeNull();
  },
);

it("replays only earned badges and refuses a second request while the scene starts", async () => {
  const value = experience();
  const waiting = deferred<boolean>();
  value.replay.mockReturnValueOnce(waiting.promise).mockResolvedValueOnce(true);
  mocks.experience.mockReturnValue(value);
  fetcher.mockResolvedValue(Response.json({ items: [reserve, month] }));
  render(<AchievementCollectionClient />);
  const farol = await screen.findByRole("button", {
    name: "Rever celebração: Farol da Reserva",
  });
  const monthReplay = screen.getByRole("button", {
    name: "Rever celebração: Primeiro mês conferido",
  });
  // A child callback may be invoked with a badge that has since become stale.
  act(() => lastReady().onReplay("wealth-100000"));
  expect(value.replay).not.toHaveBeenCalled();
  fireEvent.click(farol);
  expect(value.replay).toHaveBeenCalledWith(
    "reserve-lighthouse",
    "first-verified",
  );
  expect((monthReplay as HTMLButtonElement).disabled).toBe(true);
  // A queued callback can still reach the parent despite the disabled button.
  act(() => lastReady().onReplay("first-month-reviewed"));
  expect(value.replay).toHaveBeenCalledTimes(1);
  await act(async () => waiting.resolve(false));
  expect(screen.getByRole("status").textContent).toContain(
    "Não foi possível rever",
  );
  await userEvent.click(monthReplay);
  expect(value.replay).toHaveBeenLastCalledWith(
    "first-month-reviewed",
    undefined,
  );
  expect(screen.queryByRole("status")).toBeNull();
});

it("only changes the reserve frame after a successful save, allowing recovery after failure", async () => {
  const value = experience();
  const waiting = deferred<void>();
  value.setFrame
    .mockReturnValueOnce(waiting.promise)
    .mockResolvedValueOnce(undefined)
    .mockResolvedValueOnce(undefined);
  mocks.experience.mockReturnValue(value);
  fetcher.mockResolvedValue(Response.json({ items: [reserve, month] }));
  const user = userEvent.setup();
  render(<AchievementCollectionClient />);
  const frame = await screen.findByRole("switch", {
    name: "Moldura da Reserva",
  });
  expect(frame.getAttribute("aria-checked")).toBe("false");
  await user.click(frame);
  expect((frame as HTMLButtonElement).disabled).toBe(true);
  expect(frame.getAttribute("aria-checked")).toBe("false");
  await act(async () => waiting.reject(new Error("write failed")));
  expect(screen.getByRole("alert").textContent).toContain(
    "Não foi possível atualizar a moldura",
  );
  await user.click(frame);
  expect(value.setFrame).toHaveBeenLastCalledWith(true);
  expect(frame.getAttribute("aria-checked")).toBe("true");
  expect(screen.queryByRole("alert")).toBeNull();
  expect(screen.getByText("Primeiro mês conferido")).toBeTruthy();
  await user.click(frame);
  expect(value.setFrame).toHaveBeenLastCalledWith(false);
  expect(frame.getAttribute("aria-checked")).toBe("false");

  expect(screen.queryByText("Som das conquistas")).toBeNull();
  expect(screen.queryByRole("button", { name: "Ouvir exemplo" })).toBeNull();
});

it("shows API progress through the real Minhas conquistas page", async () => {
  fetcher.mockResolvedValue(
    Response.json({
      items: [reserve],
      progress: { "wealth-50000": 75 },
    }),
  );
  render(<AchievementsPage />);
  expect(await screen.findByText("Faltam 25%")).toBeTruthy();
  expect(
    screen.getByRole("region", { name: "Próximas conquistas" }),
  ).toBeTruthy();
  expect(
    screen.getByRole("button", { name: "Rever celebração: Farol da Reserva" }),
  ).toBeTruthy();
});
