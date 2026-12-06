// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import {
  AchievementHost,
  useAchievementExperience,
} from "@/components/achievements/achievement-host";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/components/achievements/celebration-stage", () => {
  throw new Error("Synthetic lazy-stage load failure");
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("returns control to the collection when the celebration bundle fails to load", async () => {
  vi.spyOn(document, "hasFocus").mockReturnValue(true);
  vi.stubGlobal(
    "fetch",
    vi.fn(async () =>
      Response.json({ earned: false, pending: false, frameEnabled: false }),
    ),
  );
  const outcomes: boolean[] = [];
  function Collection() {
    const experience = useAchievementExperience();
    return (
      <button
        onClick={async () => {
          if (experience)
            outcomes.push(await experience.replay("wealth-10000"));
        }}
      >
        Rever conquista
      </button>
    );
  }
  render(
    <AchievementHost
      accountId="synthetic-own"
      enabled
      mobileMenuOpen={false}
      deliveryRef={{ current: null }}
    >
      <Collection />
    </AchievementHost>,
  );
  const replay = screen.getByRole("button", { name: "Rever conquista" });
  await act(async () => {
    replay.click();
    await vi.waitFor(() => expect(outcomes).toEqual([false]));
  });
  expect(screen.queryByRole("dialog")).toBeNull();
  await act(async () => {
    replay.click();
    await vi.waitFor(() => expect(outcomes).toEqual([false, false]));
  });
  expect(document.activeElement).toBe(document.body);
});
