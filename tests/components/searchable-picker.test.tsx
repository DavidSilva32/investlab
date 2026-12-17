// @vitest-environment jsdom
import {
  cleanup,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SearchablePicker } from "@/components/ui/searchable-picker";

const options = [
  { label: "Renda fixa", value: "government" },
  { label: "Ações brasileiras", value: "equities", group: "Bolsa" },
  { label: "Fundos de ações", value: "fund-equity", group: "Bolsa" },
];

beforeEach(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  Object.defineProperty(Element.prototype, "scrollIntoView", {
    configurable: true,
    value: () => undefined,
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("SearchablePicker", () => {
  it("finds an accented label by keyboard but submits its unique value as form data", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    function Fixture() {
      const [value, setValue] = useState("government");
      return (
        <form aria-label="Classificação">
          <SearchablePicker
            id="asset-kind"
            name="assetKind"
            required
            label="Tipo de investimento"
            searchLabel="Buscar tipo"
            options={options}
            value={value}
            onValueChange={(value) => {
              setValue(value);
              onChange(value);
            }}
          />
        </form>
      );
    }
    render(<Fixture />);
    const trigger = screen.getByRole("combobox", {
      name: "Tipo de investimento",
    });
    expect(trigger.getAttribute("aria-required")).toBe("true");
    expect(trigger.textContent).toContain("Renda fixa");
    await user.tab();
    expect(document.activeElement).toBe(trigger);
    await user.keyboard("{Enter}");
    const search = screen.getByRole("combobox", { name: "Buscar tipo" });
    expect(document.activeElement).toBe(search);
    expect(
      within(screen.getByRole("group", { name: "Bolsa" })).getAllByRole(
        "option",
      ),
    ).toHaveLength(2);
    await user.type(search, "acoes brasileiras");
    expect(
      screen.getAllByRole("option").map((option) => option.textContent),
    ).toEqual(["Ações brasileiras"]);
    await user.keyboard("{Enter}");
    await waitFor(() => expect(document.activeElement).toBe(trigger));
    expect(trigger.textContent).toContain("Ações brasileiras");
    expect(onChange).toHaveBeenCalledExactlyOnceWith("equities");
    expect(
      new FormData(
        screen.getByRole<HTMLFormElement>("form", { name: "Classificação" }),
      ).get("assetKind"),
    ).toBe("equities");
  });

  it("reports an empty search and restores trigger focus and options on Escape", async () => {
    const user = userEvent.setup();
    const change = vi.fn();
    render(
      <SearchablePicker
        label="Classe"
        value=""
        options={options}
        onValueChange={change}
      />,
    );
    const trigger = screen.getByRole("combobox", { name: "Classe" });
    await user.click(trigger);
    await user.type(
      screen.getByRole("combobox", { name: "Buscar opções" }),
      "não disponível",
    );
    expect(screen.getByText("Nenhuma opção encontrada.")).toBeTruthy();
    await user.keyboard("{Escape}");
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    await waitFor(() => expect(document.activeElement).toBe(trigger));
    await user.keyboard("{Enter}");
    expect(screen.getAllByRole("option")).toHaveLength(3);
    expect(change).not.toHaveBeenCalled();
  });

  it("exposes errors structurally and leaves disabled controls out of form data", async () => {
    const user = userEvent.setup();
    render(
      <form aria-label="Teste">
        <SearchablePicker
          label="Classe"
          disabled
          name="assetKind"
          value="government"
          options={options}
          onValueChange={() => {}}
          errorMessage="Escolha o tipo."
        />
      </form>,
    );
    const trigger = screen.getByRole("combobox", { name: "Classe" });
    expect(trigger.getAttribute("aria-invalid")).toBe("true");
    expect(trigger.getAttribute("aria-describedby")).toBe(
      screen.getByRole("alert").id,
    );
    await user.click(trigger);
    expect(screen.queryByRole("listbox")).toBeNull();
    expect(
      new FormData(
        screen.getByRole<HTMLFormElement>("form", { name: "Teste" }),
      ).get("assetKind"),
    ).toBeNull();
  });
});
