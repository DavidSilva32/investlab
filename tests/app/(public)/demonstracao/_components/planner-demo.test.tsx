// @vitest-environment jsdom

import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderToString } from "react-dom/server";
import userEvent from "@testing-library/user-event";
import { PlannerDemo } from "@/app/(public)/demonstracao/_components/planner-demo";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
});

describe("planner demo draft", () => {
  it.each([
    ["Revisão mensal", "Revisão de Cliente A"],
    ["Primeira revisão", "Primeira revisão de Cliente B"],
  ])("preserves keyboard focus through %s", async (label, expected) => {
    const user = userEvent.setup();
    render(<PlannerDemo />);
    const editor = () =>
      screen.getByRole<HTMLTextAreaElement>("textbox", {
        name: "Resumo para revisar",
      });
    const restore = () =>
      screen.getByRole("button", { name: "Restaurar original" });

    await user.tab();
    if (label === "Primeira revisão") await user.tab();
    expect(document.activeElement).toBe(
      screen.getByRole("button", { name: label }),
    );
    await user.keyboard("{Enter}");
    await user.tab();
    if (label === "Revisão mensal") await user.tab();
    expect(document.activeElement).toBe(
      screen.getByRole("button", { name: "Gerar resumo" }),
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
      name: "Restaurar o resumo original?",
    });
    const confirm = within(dialog).getByRole("button", {
      name: "Restaurar texto",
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
    fireEvent.click(screen.getByRole("button", { name: "Gerar resumo" }));

    const draft = screen.getByRole<HTMLTextAreaElement>("textbox", {
      name: "Resumo para revisar",
    });
    const example = draft.value;
    expect(example).toContain("Revisão de Cliente A");
    expect(
      screen.getByRole<HTMLButtonElement>("button", {
        name: "Restaurar original",
      }).disabled,
    ).toBe(true);

    fireEvent.change(draft, {
      target: { value: "Nota fictícia para a próxima reunião." },
    });
    fireEvent.click(screen.getByRole("button", { name: "Restaurar original" }));

    let dialog = screen.getByRole("alertdialog", {
      name: "Restaurar o resumo original?",
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancelar" }));
    expect(draft.value).toBe("Nota fictícia para a próxima reunião.");
    expect(screen.queryByRole("alertdialog")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Restaurar original" }));
    dialog = screen.getByRole("alertdialog", {
      name: "Restaurar o resumo original?",
    });
    fireEvent.click(
      within(dialog).getByRole("button", {
        name: "Restaurar texto",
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
      pick("Gerar resumo");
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

    pick("Restaurar original");
    const dialog = screen.getByRole("alertdialog", {
      name: "Restaurar o resumo original?",
    });
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Restaurar texto" }),
    );
    expect(partial.value).toContain("Primeira revisão de Cliente B");
  });
  it.each([
    ["Revisão mensal", "Cliente confere os aportes de novembro até 7/12."],
    [
      "Primeira revisão",
      "Cliente traz um extrato com data até a próxima reunião.",
    ],
  ])("mostra o próximo passo antes de gerar %s", (scenario, action) => {
    render(<PlannerDemo />);
    fireEvent.click(screen.getByRole("button", { name: scenario }));
    for (const label of ["O que mudou", "O que falta", "Próximo passo"]) {
      expect(screen.getByText(label)).toBeTruthy();
    }
    expect(screen.getByText(action)).toBeTruthy();
    expect(
      screen.queryByRole("textbox", { name: "Resumo para revisar" }),
    ).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Gerar resumo" }));
    expect(
      screen.getByRole<HTMLTextAreaElement>("textbox", {
        name: "Resumo para revisar",
      }).value,
    ).toContain(action);
  });
});

describe("salvamento do resumo", () => {
  it("não expõe rascunhos locais durante a renderização no servidor", () => {
    localStorage.setItem(
      "investlab:planner-demo:v1",
      JSON.stringify({
        selected: "first",
        drafts: { first: "Nota que não vai para o servidor" },
      }),
    );
    const read = vi.spyOn(Storage.prototype, "getItem");
    const html = renderToString(<PlannerDemo />);
    expect(html).toContain("Gerar resumo");
    expect(html).not.toContain("Nota que não vai para o servidor");
    expect(read).not.toHaveBeenCalled();
  });

  function edit() {
    const editor = screen.getByRole<HTMLTextAreaElement>("textbox", {
      name: "Resumo para revisar",
    });
    return editor;
  }

  it("retém o resumo salvo por cenário após remontagem e não salva rascunho por acidente", () => {
    const view = render(<PlannerDemo />);
    const click = (name: string) =>
      fireEvent.click(screen.getByRole("button", { name }));
    click("Gerar resumo");
    fireEvent.change(edit(), { target: { value: "Arquivo A" } });
    expect(screen.getByRole("status").textContent).toContain(
      "Alterações não salvas",
    );
    click("Salvar resumo");
    expect(screen.getByRole("status").textContent).toContain(
      "Resumo salvo neste navegador",
    );
    fireEvent.change(edit(), { target: { value: "Não salvar A" } });
    click("Voltar ao último salvo");
    expect(edit().value).toBe("Arquivo A");
    fireEvent.change(edit(), { target: { value: "Rascunho não salvo" } });

    click("Primeira revisão");
    click("Gerar resumo");
    fireEvent.change(edit(), { target: { value: "Arquivo B" } });
    click("Salvar resumo");
    view.unmount();
    render(<PlannerDemo />);
    expect(edit().value).toBe("Arquivo B");
    click("Revisão mensal");
    expect(edit().value).toBe("Arquivo A");
  });

  it("preserva o editor quando o navegador não aceita a gravação", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("storage blocked", "QuotaExceededError");
    });
    render(<PlannerDemo />);
    fireEvent.click(screen.getByRole("button", { name: "Gerar resumo" }));
    fireEvent.change(edit(), { target: { value: "Manter editável" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar resumo" }));
    expect(screen.getByRole("status").textContent).toContain(
      "Não foi possível salvar",
    );
    expect(edit().value).toBe("Manter editável");
  });

  it("mantém a criação disponível quando a leitura está bloqueada ou corrompida", () => {
    const read = vi
      .spyOn(Storage.prototype, "getItem")
      .mockImplementation(() => {
        throw new DOMException("storage blocked", "SecurityError");
      });
    const blocked = render(<PlannerDemo />);
    fireEvent.click(screen.getByRole("button", { name: "Gerar resumo" }));
    expect(screen.getByRole("status").textContent).toContain(
      "Não foi possível salvar",
    );
    blocked.unmount();
    read.mockRestore();

    localStorage.setItem("investlab:planner-demo:v1", "[invalid-json");
    render(<PlannerDemo />);
    expect(screen.queryByRole("textbox")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Gerar resumo" }));
    expect(edit().value).toContain("Cliente A");
  });
});
