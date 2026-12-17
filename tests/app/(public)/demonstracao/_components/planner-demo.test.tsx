// @vitest-environment jsdom

import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import userEvent from "@testing-library/user-event";
import { PlannerDemo } from "@/app/(public)/demonstracao/_components/planner-demo";

afterEach(cleanup);

describe("planner demo draft", () => {
  it.each([
    ["Revisão mensal", "Revisão de Marina Costa"],
    ["Primeira revisão", "Primeira revisão de Ana Lima"],
  ])("preserves keyboard focus through %s", async (label, expected) => {
    const user = userEvent.setup();
    render(<PlannerDemo />);
    const editor = () =>
      screen.getByRole<HTMLTextAreaElement>("textbox", {
        name: "Resumo para revisar",
      });
    const restore = () =>
      screen.getByRole("button", { name: "Restaurar resumo de exemplo" });

    await user.tab();
    if (label === "Primeira revisão") await user.tab();
    expect(document.activeElement).toBe(
      screen.getByRole("button", { name: label }),
    );
    await user.keyboard("{Enter}");
    await user.tab();
    if (label === "Revisão mensal") await user.tab();
    expect(document.activeElement).toBe(
      screen.getByRole("button", { name: "Gerar resumo de exemplo" }),
    );
    await user.keyboard("{Enter}");
    expect(document.activeElement).toBe(editor());
    expect(editor().value).toContain(expected);

    await user.clear(editor());
    await user.keyboard("Preservar esta nota fictícia");
    await user.tab({ shift: true });
    expect(document.activeElement).toBe(restore());
    await user.keyboard("{Enter}");
    await user.keyboard("{Escape}");
    await waitFor(() => expect(document.activeElement).toBe(restore()));
    expect(editor().value).toBe("Preservar esta nota fictícia");

    await user.keyboard("{Enter}");
    const dialog = screen.getByRole("alertdialog", {
      name: "Descartar suas alterações?",
    });
    const confirm = within(dialog).getByRole("button", {
      name: "Restaurar exemplo",
    });
    expect(document.activeElement).toBe(
      within(dialog).getByRole("button", { name: "Cancelar" }),
    );
    await user.tab();
    expect(document.activeElement).toBe(confirm);
    await user.keyboard("{Enter}");
    await waitFor(() => expect(document.activeElement).toBe(editor()));
    expect(editor().value).toContain(expected);
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });
  it("generates the example, protects edits on cancel, and restores on confirmation", () => {
    render(<PlannerDemo />);

    expect(
      screen.queryByRole("textbox", { name: "Resumo para revisar" }),
    ).toBeNull();
    fireEvent.click(
      screen.getByRole("button", { name: "Gerar resumo de exemplo" }),
    );

    const draft = screen.getByRole<HTMLTextAreaElement>("textbox", {
      name: "Resumo para revisar",
    });
    const example = draft.value;
    expect(example).toContain("Revisão de Marina Costa");
    expect(
      screen.getByRole<HTMLButtonElement>("button", {
        name: "Restaurar resumo de exemplo",
      }).disabled,
    ).toBe(true);

    fireEvent.change(draft, {
      target: { value: "Nota fictícia para a próxima reunião." },
    });
    fireEvent.click(
      screen.getByRole("button", { name: "Restaurar resumo de exemplo" }),
    );

    let dialog = screen.getByRole("alertdialog", {
      name: "Descartar suas alterações?",
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancelar" }));
    expect(draft.value).toBe("Nota fictícia para a próxima reunião.");
    expect(screen.queryByRole("alertdialog")).toBeNull();

    fireEvent.click(
      screen.getByRole("button", { name: "Restaurar resumo de exemplo" }),
    );
    dialog = screen.getByRole("alertdialog", {
      name: "Descartar suas alterações?",
    });
    fireEvent.click(
      within(dialog).getByRole("button", {
        name: "Restaurar exemplo",
      }),
    );
    expect(draft.value).toBe(example);
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });
  it("separates missing data and preserves a draft for each fictitious scenario", () => {
    render(<PlannerDemo />);
    const pick = (name: string) =>
      fireEvent.click(screen.getByRole("button", { name }));
    const generate = () => {
      pick("Gerar resumo de exemplo");
      return screen.getByRole<HTMLTextAreaElement>("textbox", {
        name: "Resumo para revisar",
      });
    };

    fireEvent.change(generate(), {
      target: { value: "Minha revisão mensal." },
    });
    pick("Primeira revisão");
    expect(
      screen
        .getByRole("button", { name: "Primeira revisão" })
        .getAttribute("aria-pressed"),
    ).toBe("true");
    expect(screen.getByText("Não informado")).toBeTruthy();
    expect(screen.getByText("Sem data de referência")).toBeTruthy();
    expect(screen.getByText("Sem revisão anterior")).toBeTruthy();
    expect(screen.queryByText("R$ 0,00")).toBeNull();

    const partial = generate();
    expect(partial.value).toContain("Aporte deste mês: não informado.");
    expect(partial.value).toContain("Carteira: sem data de referência.");
    fireEvent.change(partial, { target: { value: "Meu primeiro resumo." } });
    pick("Revisão mensal");
    expect(
      screen.getByRole<HTMLTextAreaElement>("textbox", {
        name: "Resumo para revisar",
      }).value,
    ).toBe("Minha revisão mensal.");
    pick("Primeira revisão");
    expect(partial.value).toBe("Meu primeiro resumo.");

    pick("Restaurar resumo de exemplo");
    const dialog = screen.getByRole("alertdialog", {
      name: "Descartar suas alterações?",
    });
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Restaurar exemplo" }),
    );
    expect(partial.value).toContain("Primeira revisão de Ana Lima");
  });
  it.each([
    ["Revisão mensal", "Marina confere os aportes de novembro até 7/12."],
    ["Primeira revisão", "Ana traz um extrato com data até a próxima reunião."],
  ])("mostra o próximo passo antes de gerar %s", (scenario, action) => {
    render(<PlannerDemo />);
    fireEvent.click(screen.getByRole("button", { name: scenario }));
    for (const label of [
      "O que mudou",
      "O que falta",
      "Próximo passo de exemplo",
    ]) {
      expect(screen.getByText(label)).toBeTruthy();
    }
    expect(screen.getByText(action)).toBeTruthy();
    expect(
      screen.queryByRole("textbox", { name: "Resumo para revisar" }),
    ).toBeNull();
    fireEvent.click(
      screen.getByRole("button", { name: "Gerar resumo de exemplo" }),
    );
    expect(
      screen.getByRole<HTMLTextAreaElement>("textbox", {
        name: "Resumo para revisar",
      }).value,
    ).toContain(action);
  });
});
