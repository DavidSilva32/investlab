// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import { ReservePractice } from "@/app/(private)/learn/_components/reserve-practice";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("lets a learner retry a fictional expense exercise using only the keyboard", async () => {
  const user = userEvent.setup();
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  render(<ReservePractice />);
  const trigger = screen.getByRole("button", {
    name: "Praticar com um exemplo",
  });
  expect(trigger.getAttribute("aria-expanded")).toBe("false");
  await user.tab();
  expect(document.activeElement).toBe(trigger);
  await user.keyboard("{Enter}");
  expect(trigger.getAttribute("aria-expanded")).toBe("true");
  expect(screen.getByText("Lazer que pode esperar")).toBeTruthy();
  expect(screen.queryByText("Fora dos gastos essenciais")).toBeNull();
  expect(screen.getByText(/dinheiro precisa estar acessível/)).toBeTruthy();
  await user.tab();
  await user.keyboard("{Enter}");
  expect(screen.getByRole("status").textContent).toContain(
    "cobre só a moradia",
  );
  expect(screen.getByRole("status").textContent).toContain("Tente de novo.");
  expect(screen.getByText("Fora dos gastos essenciais")).toBeTruthy();
  await user.tab();
  await user.tab();
  await user.keyboard("{Enter}");
  expect(screen.getByRole("status").textContent).toContain("inclui lazer");
  await user.keyboard("{Shift>}{Tab}{/Shift}");
  await user.keyboard(" ");
  expect(screen.getByRole("status").textContent).toContain("Acertou!");
  expect(screen.getByRole("status").textContent).toContain("R$ 1.500");
  expect(
    screen
      .getByRole("button", { name: "R$ 1.500" })
      .getAttribute("aria-pressed"),
  ).toBe("true");
  expect(fetch).not.toHaveBeenCalled();
});
