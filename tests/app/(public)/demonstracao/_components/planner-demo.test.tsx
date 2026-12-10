// @vitest-environment jsdom

import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { PlannerDemo } from "@/app/(public)/demonstracao/_components/planner-demo";

describe("planner demo draft", () => {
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
});
