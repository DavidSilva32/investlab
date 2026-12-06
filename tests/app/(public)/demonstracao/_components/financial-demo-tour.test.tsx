// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it } from "vitest";
import { FinancialDemoTour } from "@/app/(public)/demonstracao/_components/financial-demo-tour";

afterEach(cleanup);

it("takes focus to the next action with keyboard or touch and keeps initial state", async () => {
  render(<FinancialDemoTour />);
  const user = userEvent.setup();
  await user.click(
    screen.getByRole("button", { name: /Adicionar compra de mercado/ }),
  );
  const next = screen.getByRole("button", { name: /Ver a reserva/ });
  next.focus();
  await user.keyboard("{Enter}");
  const assistant = screen.getByRole("button", {
    name: /Experimentar o assistente/,
  });
  expect(document.activeElement).toBe(assistant);
  await user.pointer([
    { keys: "[TouchA>]", target: assistant },
    { keys: "[/TouchA]", target: assistant },
  ]);
  expect(document.activeElement).toBe(
    screen.getByRole("button", { name: /Onde está a maior parte/ }),
  );
  await user.keyboard("{Enter}");
  expect(screen.getByText(/renda fixa: 40%/)).toBeTruthy();
  const lastTab = screen.getByRole("tab", { name: /Assistente/ });
  lastTab.focus();
  await user.keyboard("{ArrowLeft}");
  const reserveTab = screen.getByRole("tab", { name: /Reserva/ });
  expect(document.activeElement).toBe(reserveTab);
  await user.keyboard("{ArrowLeft}");
  expect(
    screen.getByRole("button", { name: /Desfazer compra de exemplo/ }),
  ).toBeTruthy();
});
