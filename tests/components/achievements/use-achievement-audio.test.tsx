// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useAchievementAudio } from "@/components/achievements/use-achievement-audio";

const io = vi.hoisted(() => ({
  play: vi.fn(),
  stop: vi.fn(),
  prime: vi.fn(),
  dispose: vi.fn(),
  factory: vi.fn(),
}));
vi.mock("@/lib/achievement-chimes", () => ({
  createAchievementChimePlayer: io.factory,
}));

beforeEach(() => {
  vi.clearAllMocks();
  io.factory.mockReturnValue(io);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it("is silent before a reveal and plays by default regardless of an old sound setting", () => {
  const read = vi.spyOn(Storage.prototype, "getItem").mockReturnValue("off");
  const subscribe = vi.spyOn(window, "addEventListener");
  const { result } = renderHook(() =>
    useAchievementAudio("synthetic-own", true),
  );
  window.dispatchEvent(new Event("pointerdown"));
  expect(io.factory).not.toHaveBeenCalled();
  const listener = subscribe.mock.calls.find(
    ([name]) => name === "pointerdown",
  )?.[1] as EventListener;
  listener({ isTrusted: true } as Event);
  listener({ isTrusted: true } as Event);
  expect(io.factory).toHaveBeenCalledOnce();
  expect(io.prime).toHaveBeenCalledTimes(2);
  expect(io.play).not.toHaveBeenCalled();

  act(() => result.current.play("reserve-lighthouse"));
  expect(io.play).toHaveBeenCalledExactlyOnceWith("reserve-lighthouse");
  expect(read).not.toHaveBeenCalled();
  act(() => result.current.stop());
  expect(io.stop).toHaveBeenCalledOnce();
});

it("disposes the player across accounts and when achievements become inaccessible", () => {
  const { result, rerender } = renderHook(
    ({ id, enabled }) => useAchievementAudio(id, enabled),
    { initialProps: { id: "synthetic-own", enabled: true } },
  );
  act(() => result.current.play("first-month-reviewed"));
  rerender({ id: "synthetic-other", enabled: true });
  expect(io.dispose).toHaveBeenCalledOnce();
  act(() => result.current.play("wealth-10000"));
  expect(io.factory).toHaveBeenCalledTimes(2);
  rerender({ id: "synthetic-other", enabled: false });
  act(() => result.current.play("first-month-reviewed"));
  expect(io.dispose).toHaveBeenCalledTimes(2);
  expect(io.play).toHaveBeenCalledTimes(2);
});
