// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAchievementAudio } from "@/components/achievements/use-achievement-audio";

const io = vi.hoisted(() => ({
  play: vi.fn(),
  stop: vi.fn(),
  factory: vi.fn(),
}));
vi.mock("@/lib/achievement-chimes", () => ({
  createAchievementChimePlayer: io.factory,
}));

beforeEach(() => {
  vi.clearAllMocks();
  window.localStorage.clear();
  io.factory.mockReturnValue({ play: io.play, stop: io.stop });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("achievement sound preference", () => {
  it("renders a silent server snapshot without consulting browser preferences", () => {
    localStorage.setItem("investlab:achievement-sound:synthetic-own", "on");
    const readStored = vi.spyOn(Storage.prototype, "getItem");
    function SoundStatus() {
      const { soundEnabled } = useAchievementAudio("synthetic-own", true);
      return <output>{soundEnabled ? "Com som" : "Sem som"}</output>;
    }
    expect(renderToString(<SoundStatus />)).toContain("Sem som");
    expect(readStored).not.toHaveBeenCalled();
    expect(io.factory).not.toHaveBeenCalled();
  });

  it("starts silent and previews once without changing the selected default", () => {
    const { result } = renderHook(() =>
      useAchievementAudio("synthetic-own", true),
    );
    expect(result.current.soundEnabled).toBe(false);
    act(() => result.current.play("reserve-lighthouse"));
    expect(io.factory).not.toHaveBeenCalled();
    act(() => result.current.play("reserve-lighthouse", true));
    expect(io.play).toHaveBeenCalledExactlyOnceWith("reserve-lighthouse");
    expect(result.current.soundEnabled).toBe(false);
    expect(window.localStorage.length).toBe(0);

    act(() => result.current.setSoundEnabled(true));
    expect(result.current.soundEnabled).toBe(true);
    act(() => result.current.play("wealth-100000"));
    expect(io.play).toHaveBeenLastCalledWith("wealth-100000");
    act(() => result.current.setSoundEnabled(false));
    expect(io.stop).toHaveBeenCalled();
    expect(result.current.soundEnabled).toBe(false);
  });

  it("separates owner/device choices and stops when the account/scope changes", () => {
    window.localStorage.setItem(
      "investlab:achievement-sound:synthetic-own",
      "on",
    );
    const { result, rerender } = renderHook(
      ({ id, enabled }) => useAchievementAudio(id, enabled),
      { initialProps: { id: "synthetic-own", enabled: true } },
    );
    expect(result.current.soundEnabled).toBe(true);
    act(() => result.current.play("first-month-reviewed"));
    rerender({ id: "synthetic-other", enabled: true });
    expect(result.current.soundEnabled).toBe(false);
    expect(io.stop).toHaveBeenCalled();
    act(() => {
      window.localStorage.setItem(
        "investlab:achievement-sound:synthetic-other",
        "on",
      );
      window.dispatchEvent(
        new StorageEvent("storage", {
          key: "investlab:achievement-sound:synthetic-other",
        }),
      );
    });
    expect(result.current.soundEnabled).toBe(true);
    rerender({ id: "synthetic-other", enabled: false });
    act(() => result.current.play("first-month-reviewed", true));
    act(() => result.current.setSoundEnabled(false));
    expect(io.play).toHaveBeenCalledTimes(1);
  });

  it("ignores account preferences from another tab and stops for storage clear", () => {
    const key = "investlab:achievement-sound:synthetic-own";
    localStorage.setItem(key, "on");
    const { result } = renderHook(() =>
      useAchievementAudio("synthetic-own", true),
    );
    expect(result.current.soundEnabled).toBe(true);
    act(() => result.current.play("first-month-reviewed"));
    act(() => {
      localStorage.clear();
      window.dispatchEvent(
        new StorageEvent("storage", {
          key: "investlab:achievement-sound:synthetic-other",
        }),
      );
    });
    expect(result.current.soundEnabled).toBe(true);
    expect(io.stop).not.toHaveBeenCalled();
    act(() => {
      window.dispatchEvent(new StorageEvent("storage", { key: null }));
    });
    expect(result.current.soundEnabled).toBe(false);
    expect(io.stop).toHaveBeenCalledOnce();
  });

  it("uses a silent-until-chosen fallback when the browser cannot read or write storage", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("Storage not available");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("Storage not available");
    });
    const { result } = renderHook(() => useAchievementAudio("synthetic", true));
    expect(result.current.soundEnabled).toBe(false);
    act(() => result.current.setSoundEnabled(true));
    expect(result.current.soundEnabled).toBe(true);
    act(() => result.current.play("reserve-lighthouse"));
    expect(io.play).toHaveBeenCalledExactlyOnceWith("reserve-lighthouse");
  });
});
