// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { DashboardLearningEntry } from "@/app/(private)/_components/dashboard-learning-entry";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("offers a stable course shortcut without fetching or mounting a late list", () => {
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  render(<DashboardLearningEntry />);
  expect(screen.getByRole("region", { name: "Aprender" })).toBeTruthy();
  expect(
    screen.getByRole("link", { name: "Ver cursos" }).getAttribute("href"),
  ).toBe("/aprender");
  expect(screen.queryByRole("list")).toBeNull();
  expect(fetch).not.toHaveBeenCalled();
});
