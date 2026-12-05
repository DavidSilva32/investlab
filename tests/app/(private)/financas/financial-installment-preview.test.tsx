// @vitest-environment jsdom

import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import { FinancialInstallmentPreview } from "@/app/(private)/financas/_components/financial-installment-preview";

afterEach(cleanup);

it("shows a finite schedule with dates and cents without saving anything", async () => {
  const user = userEvent.setup();
  const fetch = vi.spyOn(globalThis, "fetch");
  try {
    render(<FinancialInstallmentPreview />);
    const trigger = screen.getByRole("button", {
      name: "Simular compra parcelada",
    });
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    trigger.focus();
    await user.keyboard("{Enter}");

    const amount = screen.getByLabelText("Valor total (R$)");
    const count = screen.getByLabelText("Número de parcelas");
    const first = screen.getByLabelText("Primeiro vencimento");
    const submit = screen.getByRole("button", { name: "Ver parcelas" });
    expect(amount.getAttribute("inputmode")).toBe("decimal");
    expect(count.getAttribute("inputmode")).toBe("numeric");
    expect(
      screen.getByText("Nenhum lançamento será salvo.", { exact: false }),
    ).toBeTruthy();

    await user.click(submit);
    expect(screen.getByRole("alert").textContent).toContain(
      "Informe um valor maior",
    );
    await user.type(amount, "100,00");
    await user.type(count, "3");
    await user.click(submit);
    expect(screen.getByRole("alert").textContent).toContain(
      "Informe uma data válida",
    );
    fireEvent.change(first, { target: { value: "2026-12-31" } });
    await user.click(submit);

    const region = screen.getByRole("region", { name: "Prévia de parcelas" });
    expect(region.textContent).toMatch(/Total: R\$\s100,00/);
    const rows = within(region).getAllByRole("listitem");
    expect(rows).toHaveLength(3);
    expect(rows[0].textContent).toMatch(/31\/12\/2026.*R\$\s33,34/);
    expect(rows[2].textContent).toMatch(/28\/02\/2027.*R\$\s33,33/);

    await user.clear(count);
    expect(document.contains(region)).toBe(false);
    expect(fetch).not.toHaveBeenCalled();
  } finally {
    fetch.mockRestore();
  }
});
