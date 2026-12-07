// @vitest-environment jsdom
import React from "react";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { CelebrationStage } from "@/components/achievements/celebration-stage";

function motion(reduced = false) {
  let onChange: (() => void) | undefined;
  const media = {
    matches: reduced,
    addEventListener: vi.fn((_name: string, listener: () => void) => {
      onChange = listener;
    }),
    removeEventListener: vi.fn(),
  };
  vi.stubGlobal(
    "matchMedia",
    vi.fn(() => media),
  );
  return {
    media,
    change(next: boolean) {
      media.matches = next;
      onChange?.();
    },
  };
}

function stage() {
  const onDismiss = vi.fn();
  const onView = vi.fn();
  const view = render(
    <CelebrationStage
      achievement="reserve-lighthouse"
      onDismiss={onDismiss}
      onViewAchievements={onView}
    />,
  );
  return { ...view, onDismiss, onView };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("Reserva de emergência concluída", () => {
  it("keeps existing focus, reveals after the lantern, and settles within four seconds", () => {
    const { media } = motion();
    render(<button type="button">Ainda no aplicativo</button>);
    screen.getByRole("button", { name: "Ainda no aplicativo" }).focus();
    const { onView, unmount } = stage();
    expect(document.activeElement?.textContent).toBe("Ainda no aplicativo");
    expect(screen.getByRole("button", { name: "Pular" })).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "Fechar celebração" }),
    ).toBeTruthy();
    expect(screen.queryByRole("heading")).toBeNull();
    expect(screen.getByRole("status").textContent).toBe("");
    act(() => vi.advanceTimersByTime(2200));
    expect(screen.getByRole("heading").textContent).toBe(
      "Reserva de emergência concluída",
    );
    expect(screen.getByRole("status").textContent).toContain(
      "Reserva de emergência concluída",
    );
    expect(screen.getAllByRole("heading")).toHaveLength(1);
    expect(
      screen.queryByRole("button", { name: "Ver minhas conquistas" }),
    ).toBeNull();
    act(() => vi.advanceTimersByTime(1300));
    expect(
      screen.getByTestId("achievement-celebration-stage").dataset.phase,
    ).toBe("final");
    fireEvent.click(
      screen.getByRole("button", { name: "Ver minhas conquistas" }),
    );
    expect(onView).toHaveBeenCalledOnce();
    unmount();
    expect(media.removeEventListener).toHaveBeenCalledOnce();
  });

  it("skips to the complete accessible frame and focuses the explicit next action", () => {
    motion();
    stage();
    fireEvent.click(screen.getByRole("button", { name: "Pular" }));
    act(() => vi.advanceTimersByTime(25));
    expect(document.activeElement?.textContent).toContain(
      "Ver minhas conquistas",
    );
    act(() => vi.advanceTimersByTime(2200));
    expect(screen.getByTestId("reserve-lighthouse-art").dataset.phase).toBe(
      "final",
    );
  });

  it("starts in the equivalent static frame when reduced motion is enabled", () => {
    motion(true);
    const { onDismiss } = stage();
    expect(screen.getByTestId("reserve-lighthouse-art").dataset.phase).toBe(
      "final",
    );
    expect(screen.getByRole("heading").textContent).toBe(
      "Reserva de emergência concluída",
    );
    fireEvent.click(screen.getByRole("button", { name: "Fechar celebração" }));
    expect(onDismiss).toHaveBeenCalledOnce();
  });

  it("distinguishes a verified existing reserve from a newly-crossed threshold", () => {
    motion(true);
    render(
      <CelebrationStage
        achievement="reserve-lighthouse"
        recognition="first-verified"
        onDismiss={vi.fn()}
        onViewAchievements={vi.fn()}
      />,
    );
    expect(screen.getByRole("heading").textContent).toBe(
      "Reserva de emergência concluída",
    );
    expect(screen.getByRole("status").textContent).toContain(
      "sua reserva de emergência já atingiu a meta registrada",
    );
    expect(screen.getByRole("status").textContent).not.toContain(
      "chegou à meta",
    );
  });

  it.each([
    ["first-month-reviewed", "Primeiro mês conferido", 1720],
    ["wealth-10000", "Primeira base", 2260],
    ["wealth-50000", "Novos horizontes", 2260],
    ["wealth-100000", "A constelação", 2260],
  ] as const)(
    "plays %s through the shared stage once",
    (achievement, title, revealMs) => {
      motion();
      const onReveal = vi.fn();
      render(
        <CelebrationStage
          achievement={achievement}
          onReveal={onReveal}
          onDismiss={vi.fn()}
          onViewAchievements={vi.fn()}
        />,
      );
      act(() => vi.advanceTimersByTime(revealMs - 1));
      expect(screen.queryByRole("heading")).toBeNull();
      expect(onReveal).not.toHaveBeenCalled();
      act(() => vi.advanceTimersByTime(1));
      expect(screen.getByRole("heading").textContent).toBe(title);
      expect(screen.getByRole("status").textContent?.split(title)).toHaveLength(
        2,
      );
      act(() => vi.advanceTimersByTime(2000));
      expect(onReveal).toHaveBeenCalledOnce();
      expect(
        screen.getByTestId("achievement-celebration-stage").dataset.phase,
      ).toBe("final");
    },
  );

  it("does not invoke reveal audio after an explicit skip", () => {
    motion();
    const onReveal = vi.fn();
    const onSkip = vi.fn();
    render(
      <CelebrationStage
        achievement="first-month-reviewed"
        onReveal={onReveal}
        onSkip={onSkip}
        onDismiss={vi.fn()}
        onViewAchievements={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Pular" }));
    act(() => vi.advanceTimersByTime(2500));
    expect(onSkip).toHaveBeenCalledOnce();
    expect(onReveal).not.toHaveBeenCalled();
  });

  it("honors preference changes and ordinary Escape, without intercepting composition or handled keys", () => {
    const { change } = motion();
    const { onDismiss } = stage();
    act(() => change(false));
    expect(screen.getByTestId("reserve-lighthouse-art").dataset.phase).toBe(
      "opening",
    );
    act(() => change(true));
    expect(screen.getByTestId("reserve-lighthouse-art").dataset.phase).toBe(
      "final",
    );
    fireEvent.keyDown(window, { key: "Enter" });
    fireEvent.keyDown(window, { key: "Escape", isComposing: true });
    const handled = new KeyboardEvent("keydown", {
      key: "Escape",
      cancelable: true,
    });
    handled.preventDefault();
    fireEvent(window, handled);
    expect(onDismiss).not.toHaveBeenCalled();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onDismiss).toHaveBeenCalledOnce();
  });
});
