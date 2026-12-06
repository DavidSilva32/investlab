// @vitest-environment jsdom

import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";

import {
  PrivateAchievementCollection,
  type PrivateAchievementCollectionItem,
  type PrivateAchievementCode,
} from "@/components/achievements/private-achievement-collection";

afterEach(cleanup);

const reserve: PrivateAchievementCollectionItem = {
  code: "reserve-lighthouse",
  earnedAt: "2026-12-06T01:15:00.000Z",
};
const month: PrivateAchievementCollectionItem = {
  code: "first-month-reviewed",
  earnedAt: "2026-12-06T11:15:00-03:00",
};
const allCodes: PrivateAchievementCode[] = [
  "reserve-lighthouse",
  "first-month-reviewed",
  "wealth-10000",
  "wealth-50000",
  "wealth-100000",
];

it("differentiates loading, empty, and logical ready-with-empty without suggesting locked badges", () => {
  const { rerender } = render(<PrivateAchievementCollection state="loading" />);
  expect(screen.getByRole("status").textContent).toContain(
    "Carregando conquistas",
  );
  expect(screen.queryByRole("list")).toBeNull();
  rerender(<PrivateAchievementCollection state="empty" />);
  expect(screen.getByText("Nenhuma conquista ainda")).toBeTruthy();
  expect(screen.queryByRole("status")).toBeNull();
  rerender(
    <PrivateAchievementCollection
      state="ready"
      items={[]}
      onReplay={vi.fn()}
    />,
  );
  expect(
    screen.getByRole("region", { name: "Minhas conquistas" }),
  ).toBeTruthy();
  expect(screen.queryByRole("list")).toBeNull();
  expect(screen.queryByText("Farol da Reserva")).toBeNull();
});

it("shows the error separately with optional keyboard-accessible retry", async () => {
  const user = userEvent.setup();
  const retry = vi.fn();
  const { rerender } = render(<PrivateAchievementCollection state="error" />);
  expect(screen.getByRole("alert").textContent).toContain(
    "Não foi possível carregar",
  );
  expect(screen.queryByRole("button")).toBeNull();
  expect(screen.queryByText("Nenhuma conquista ainda")).toBeNull();
  rerender(<PrivateAchievementCollection state="error" onRetry={retry} />);
  await user.tab();
  expect(document.activeElement).toBe(
    screen.getByRole("button", { name: "Tentar novamente" }),
  );
  await user.keyboard("{Enter}");
  expect(retry).toHaveBeenCalledTimes(1);
});

it("lists only returned badges once, with deterministic Sao Paulo calendar dates", () => {
  render(
    <PrivateAchievementCollection
      state="ready"
      items={[reserve, month, reserve]}
      onReplay={vi.fn()}
    />,
  );
  const items = within(screen.getByRole("list")).getAllByRole("listitem");
  expect(items).toHaveLength(2);
  expect(
    within(items[0]).getByRole("heading", { name: "Farol da Reserva" }),
  ).toBeTruthy();
  const date1 = within(items[0]).getByText("5 de dezembro de 2026");
  expect(date1.getAttribute("datetime")).toBe("2026-12-06T01:15:00.000Z");
  const date2 = within(items[1]).getByText("6 de dezembro de 2026");
  expect(date2.getAttribute("datetime")).toBe("2026-12-06T14:15:00.000Z");
  expect(screen.queryByText("Primeira base")).toBeNull();
  expect(screen.queryByRole("switch")).toBeNull();
});

it("does not invent a date for missing offsets or invalid instants", () => {
  render(
    <PrivateAchievementCollection
      state="ready"
      onReplay={vi.fn()}
      items={[
        { ...reserve, earnedAt: "sem histórico" },
        { ...month, earnedAt: "2026-12-06T01:01:00" },
        { code: "wealth-10000", earnedAt: "2026-35-72T01:00:00Z" },
      ]}
    />,
  );
  expect(screen.getAllByText("Data de desbloqueio indisponível")).toHaveLength(
    3,
  );
  expect(screen.getByRole("list").querySelector("time")).toBeNull();
});

it("shows all earned types without their monetary thresholds, ranking or an implicit replay", () => {
  const replay = vi.fn();
  render(
    <PrivateAchievementCollection
      state="ready"
      onReplay={replay}
      items={allCodes.map((code) => ({ code, earnedAt: reserve.earnedAt }))}
    />,
  );
  const grid = screen.getByRole("list");
  for (const name of [
    "Farol da Reserva",
    "Primeiro mês conferido",
    "Primeira base",
    "Novos horizontes",
    "A constelação",
  ]) {
    expect(within(grid).getByRole("heading", { name })).toBeTruthy();
  }
  expect(grid.textContent).not.toMatch(/R\$|100\.000|50\.000|10\.000|ranking/i);
  expect(replay).not.toHaveBeenCalled();
});

it("replays one explicit keyboard activation and blocks replay when the host is already handling one", async () => {
  const replay = vi.fn();
  const frame = vi.fn();
  const user = userEvent.setup();
  const { rerender } = render(
    <PrivateAchievementCollection
      state="ready"
      onReplay={replay}
      onFrameChange={frame}
      items={[reserve, month]}
    />,
  );
  const button = within(screen.getByRole("list")).getByRole("button", {
    name: "Rever celebração: Farol da Reserva",
  });
  await user.tab();
  expect(document.activeElement).toBe(button);
  await user.keyboard(" ");
  expect(replay).toHaveBeenCalledExactlyOnceWith("reserve-lighthouse");
  expect(frame).not.toHaveBeenCalled();
  rerender(
    <PrivateAchievementCollection
      state="ready"
      onReplay={replay}
      replayPending
      onFrameChange={frame}
      items={[reserve, month]}
    />,
  );
  await user.click(
    screen.getByRole("button", {
      name: "Rever celebração: Primeiro mês conferido",
    }),
  );
  expect(replay).toHaveBeenCalledTimes(1);
  expect(frame).not.toHaveBeenCalled();
});

it("offers a controlled optional frame only for the reserve; handles pending, retry and returning to default", async () => {
  const user = userEvent.setup();
  const change = vi.fn();
  const replay = vi.fn();
  const props = {
    state: "ready",
    onReplay: replay,
    onFrameChange: change,
  } as const;
  const { rerender } = render(
    <PrivateAchievementCollection {...props} items={[month]} />,
  );
  expect(screen.queryByRole("switch")).toBeNull();
  rerender(
    <PrivateAchievementCollection {...props} items={[reserve, month]} />,
  );
  const toggle = () =>
    screen.getByRole("switch", { name: "Moldura da Reserva" });
  expect(toggle().getAttribute("aria-checked")).toBe("false");
  expect(screen.getByText("Padrão")).toBeTruthy();
  await user.click(toggle());
  expect(change).toHaveBeenLastCalledWith(true);
  rerender(
    <PrivateAchievementCollection
      {...props}
      framePending
      items={[reserve, month]}
    />,
  );
  expect(screen.getByText("Salvando…")).toBeTruthy();
  await user.click(toggle());
  expect(change).toHaveBeenCalledTimes(1);
  rerender(
    <PrivateAchievementCollection
      {...props}
      frameError
      items={[reserve, month]}
    />,
  );
  const error = screen.getByRole("alert");
  expect(toggle().getAttribute("aria-describedby")).toBe(error.id);
  await user.click(toggle());
  expect(change).toHaveBeenCalledTimes(2);
  rerender(
    <PrivateAchievementCollection
      {...props}
      items={[{ ...reserve, frameEnabled: true }, month]}
    />,
  );
  expect(toggle().getAttribute("aria-checked")).toBe("true");
  expect(screen.getByText("Em uso")).toBeTruthy();
  expect(screen.queryByRole("alert")).toBeNull();
  await user.click(toggle());
  expect(change).toHaveBeenLastCalledWith(false);
  expect(replay).not.toHaveBeenCalled();
});
