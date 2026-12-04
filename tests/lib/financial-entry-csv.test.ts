// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  downloadFinancialEntryCsv,
  financialEntryCsv,
} from "@/lib/financial-entry-csv";

const basic = {
  kind: "EXPENSE" as const,
  description: 'Pão; "trigo"\nIntegral',
  categoryName: "Alimentação",
  actualAmount: "12.34",
  actualDate: "2026-12-05",
  expectedAmount: "20",
  expectedDate: "2026-12-03",
};

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("monthly financial CSV", () => {
  it("writes one Brazilian-format row per selected-month entry and quotes text", () => {
    const csv = financialEntryCsv("2026-12", [
      basic,
      {
        ...basic,
        description: "Receita",
        kind: "INCOME",
        actualAmount: "25.00",
      },
      {
        ...basic,
        description: "Ajuste",
        kind: "INCOME",
        actualAmount: "-1.50",
      },
      { ...basic, description: "Zero", actualAmount: "0" },
      {
        ...basic,
        description: "Fora",
        actualDate: "2026-11-12",
        expectedDate: "2026-11-10",
      },
      { ...basic, description: "Em janeiro", actualDate: "2027-01-02" },
      {
        ...basic,
        description: "Sem valor",
        actualAmount: null,
        expectedDate: null,
      },
      {
        ...basic,
        description: "Prazo inválido",
        actualDate: "2026-12-00",
        expectedDate: null,
      },
    ]);
    expect(csv).toBe(
      "\uFEFFData;Descrição;Categoria;Valor;Situação\r\n" +
        '05/12/2026;"Pão; ""trigo""\nIntegral";"Alimentação";-12,34;Realizado\r\n' +
        '05/12/2026;"Receita";"Alimentação";25,00;Realizado\r\n' +
        '05/12/2026;"Ajuste";"Alimentação";-1,50;Realizado\r\n' +
        '05/12/2026;"Zero";"Alimentação";0,00;Realizado\r\n' +
        '03/12/2026;"Em janeiro";"Alimentação";-20,00;Previsto\r\n' +
        '05/12/2026;"Sem valor";"Alimentação";;Realizado\r\n',
    );
  });

  it("treats formula-like text as literal while keeping signed numeric cells", () => {
    const csv = financialEntryCsv("2026-12", [
      {
        ...basic,
        description: " = rótulo",
        categoryName: "\tAlimentação",
        actualAmount: "-1.00",
      },
      { ...basic, description: "＠receita", categoryName: " ​+nota" },
    ]);
    expect(csv).toContain('"\' = rótulo";"\'\tAlimentação";-1,00;Realizado');
    expect(csv).toContain('"\'＠receita";"\' ​+nota";-12,34;Realizado');
  });

  it("does not generate a file with no matching rows or an invalid month", () => {
    expect(financialEntryCsv("2026-13", [basic])).toBeNull();
    expect(financialEntryCsv("2026-11", [basic])).toBeNull();
    expect(financialEntryCsv("2026-12", [])).toBeNull();
  });

  it("downloads a local Blob with the selected period in the filename and revokes the URL", () => {
    vi.useFakeTimers();
    const createObjectURL = vi.fn().mockReturnValue("blob:mes-de-teste");
    const revokeObjectURL = vi.fn();
    vi.stubGlobal("URL", { createObjectURL, revokeObjectURL });
    const click = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(function (this: HTMLAnchorElement) {
        expect(this.download).toBe("lancamentos-2026-12.csv");
        expect(this.href).toBe("blob:mes-de-teste");
        expect(document.body.contains(this)).toBe(true);
      });
    downloadFinancialEntryCsv("2026-12", "fictício");
    expect(click).toHaveBeenCalledOnce();
    expect(createObjectURL.mock.calls[0][0].type).toBe(
      "text/csv;charset=utf-8",
    );
    expect(document.querySelector("a[download]")).toBeNull();
    vi.advanceTimersByTime(1000);
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:mes-de-teste");
  });
});
