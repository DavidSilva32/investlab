// @vitest-environment jsdom
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ request: vi.fn() }));
vi.mock("@/lib/api-client", () => ({ apiRequest: api.request }));
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("sonner", () => ({ toast }));

import {
  FinancialStatementImportDialog,
  isStatementImportRowIgnored,
} from "@/app/(private)/financas/_components/financial-statement-import-dialog";

const categories = [
  {
    id: "123e4567-e89b-42d3-a456-426614174000",
    kind: "EXPENSE" as const,
    name: "Alimentação",
    active: true,
  },
  {
    id: "223e4567-e89b-42d3-a456-426614174000",
    kind: "INCOME" as const,
    name: "Salário",
    active: true,
  },
  {
    id: "323e4567-e89b-42d3-a456-426614174000",
    kind: "EXPENSE" as const,
    name: "Investimentos",
    active: true,
  },
  {
    id: "423e4567-e89b-42d3-a456-426614174000",
    kind: "INCOME" as const,
    name: "Resgates de investimentos",
    active: true,
  },
];

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

const firstMatch = <Element extends HTMLElement>(matches: Element[]) =>
  matches[0];

async function chooseNewAccount(alias: string) {
  await chooseNewAccountOption();
  await userEvent.type(
    screen.getByLabelText("Nome para reconhecer esta conta"),
    alias,
  );
}

async function openAccountOptions() {
  const selector = screen.queryByRole("combobox", {
    name: "Conta para comparação",
  });
  if (!selector) {
    await userEvent.click(
      await screen.findByRole("button", {
        name: /Vincular a uma conta|Comparar com importações anteriores/,
      }),
    );
  }
  return screen.findByRole("combobox", { name: "Conta para comparação" });
}

async function chooseNewAccountOption() {
  const user = userEvent.setup();
  await user.click(await openAccountOptions());
  await user.click(
    await screen.findByRole("option", { name: "Adicionar outra conta" }),
  );
}

async function chooseSavedAccount(alias: string) {
  const user = userEvent.setup();
  await user.click(await openAccountOptions());
  await user.click(await screen.findByRole("option", { name: alias }));
}

async function chooseFileAccountSuggestion(label: string) {
  const user = userEvent.setup();
  await user.click(await openAccountOptions());
  await user.click(
    await screen.findByRole("option", {
      name: `Usar conta sugerida: ${label}`,
    }),
  );
}

function mappedPreview(description: string, hash: string) {
  return new Response(
    JSON.stringify({
      hash,
      headers: ["Data", "Descrição", "Valor"],
      mapping: {
        dateColumn: 0,
        descriptionColumn: 1,
        amountColumn: 2,
        dateFormat: "DMY",
        decimalSeparator: "COMMA",
      },
      rows: [
        {
          sourceRow: 2,
          kind: "EXPENSE",
          description,
          actualDate: "2026-11-14",
          amount: 10,
          errors: [],
          possibleDuplicate: false,
        },
      ],
    }),
    { status: 200 },
  );
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  api.request.mockReset();
  toast.error.mockReset();
  toast.success.mockReset();
});

describe("FinancialStatementImportDialog", () => {
  it("keeps a 40-line Inter preview compact without skipping unresolved duplicates", async () => {
    const rows = Array.from({ length: 40 }, (_, i) => ({
      sourceRow: i + 2,
      kind: "EXPENSE",
      description: "Synthetic transaction " + (i + 1),
      actualDate: "2026-11-14",
      amount: i + 1,
      errors: [],
      categoryId: categories[0].id,
      categorySource: "saved",
      possibleDuplicate: i >= 14,
    }));
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(
          Response.json({ hash: "h".repeat(64), detectedBank: "INTER", rows }),
        ),
    );
    render(
      <FinancialStatementImportDialog
        open
        onOpenChange={() => {}}
        categories={categories}
        onReview={vi.fn()}
        onImported={() => {}}
      />,
    );
    fireEvent.change(
      screen.getByLabelText("Selecionar extrato CSV, XLS ou XLSX"),
      { target: { files: [new File(["synthetic"], "test.csv")] } },
    );

    expect(
      await screen.findByText(/Formato compatível com Inter/),
    ).toBeTruthy();
    expect(screen.getByRole("dialog").textContent).toMatch(
      /14 para importar.*26 para revisar/,
    );
    expect(screen.queryByDisplayValue("Synthetic transaction 1")).toBeNull();
    expect(
      screen.getAllByDisplayValue("Synthetic transaction 15"),
    ).toHaveLength(2);
    expect(screen.queryByDisplayValue("Synthetic transaction 23")).toBeNull();
    expect(
      (
        screen.getByRole("button", {
          name: /Confirmar importa/,
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(true);

    await userEvent.click(
      screen.getByRole("button", { name: "Mostrar mais (18)" }),
    );
    expect(
      screen.getAllByDisplayValue("Synthetic transaction 23"),
    ).toHaveLength(2);
    await userEvent.click(
      screen.getByRole("button", { name: "Ver todas as linhas" }),
    );
    expect(screen.getAllByDisplayValue("Synthetic transaction 1")).toHaveLength(
      2,
    );
    expect(screen.getByRole("dialog").textContent).toMatch(
      /14 para importar.*26 para revisar/,
    );
  });

  it("imports a clean Inter preview without choosing a separate account", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValueOnce(
        Response.json({
          hash: "i".repeat(64),
          detectedBank: "INTER",
          accountAliases: ["Inter", "Outra conta"],
          rows: [
            {
              sourceRow: 2,
              description: "Mercado fictício",
              kind: "EXPENSE",
              categoryId: categories.find(
                (category) => category.kind === "EXPENSE",
              )!.id,
              actualDate: "2026-12-01",
              amount: 38,
              errors: [],
              alreadyImported: false,
              possibleDuplicate: false,
            },
          ],
        }),
      ),
    );
    api.request.mockResolvedValueOnce({ importedCount: 1, skippedCount: 0 });
    render(
      <FinancialStatementImportDialog
        open
        onOpenChange={vi.fn()}
        categories={categories}
        onReview={vi.fn()}
        onImported={vi.fn()}
      />,
    );
    await user.click(screen.getByRole("button", { name: /^Inter$/ }));
    fireEvent.change(
      screen.getByLabelText("Selecionar extrato CSV, XLS ou XLSX"),
      {
        target: {
          files: [
            new File(["synthetic statement"], "inter.csv", {
              type: "text/csv",
            }),
          ],
        },
      },
    );
    await screen.findByRole("button", {
      name: "Vincular a uma conta (opcional)",
    });
    expect(
      screen.queryByRole("combobox", { name: "Conta para comparação" }),
    ).toBeNull();
    expect(
      screen.queryByText(/Alguns lançamentos parecem repetidos/),
    ).toBeNull();
    await user.click(
      screen.getByRole("button", { name: "Confirmar importação" }),
    );
    await waitFor(() => expect(api.request).toHaveBeenCalledOnce());
    const sent = JSON.parse(api.request.mock.calls[0][1].body);
    expect(sent.accountAlias).toBeNull();
    expect(sent.rows).toHaveLength(1);
  });

  it("excludes an ambiguous transaction before confirming without an account", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValueOnce(
        Response.json({
          hash: "i".repeat(64),
          detectedBank: "INTER",
          accountAliases: ["Inter", "Outra conta"],
          rows: [
            {
              sourceRow: 3,
              description: "Possível repetição fictícia",
              kind: "EXPENSE",
              categoryId: categories.find(
                (category) => category.kind === "EXPENSE",
              )!.id,
              actualDate: "2026-12-01",
              amount: 42,
              errors: [],
              alreadyImported: false,
              possibleDuplicate: true,
              possibleDuplicateAccountAliases: ["Inter", "Outra conta"],
            },
            {
              sourceRow: 2,
              description: "Mercado fictício",
              kind: "EXPENSE",
              categoryId: categories.find(
                (category) => category.kind === "EXPENSE",
              )!.id,
              actualDate: "2026-12-01",
              amount: 38,
              errors: [],
              alreadyImported: false,
              possibleDuplicate: false,
            },
          ],
        }),
      ),
    );
    api.request.mockResolvedValueOnce({ importedCount: 1, skippedCount: 0 });
    render(
      <FinancialStatementImportDialog
        open
        onOpenChange={vi.fn()}
        categories={categories}
        onReview={vi.fn()}
        onImported={vi.fn()}
      />,
    );
    await user.click(screen.getByRole("button", { name: /^Inter$/ }));
    fireEvent.change(
      screen.getByLabelText("Selecionar extrato CSV, XLS ou XLSX"),
      {
        target: {
          files: [
            new File(["synthetic statement"], "inter.csv", {
              type: "text/csv",
            }),
          ],
        },
      },
    );
    await screen.findByRole("button", {
      name: "Comparar com importações anteriores",
    });
    expect(
      screen.queryByRole("combobox", { name: "Conta para comparação" }),
    ).toBeNull();
    expect(
      screen.getByRole("button", { name: "Confirmar importação" }),
    ).toHaveProperty("disabled", true);
    expect(api.request).not.toHaveBeenCalled();
    fireEvent.click(
      firstMatch(screen.getAllByRole("checkbox", { name: "Importar linha 3" })),
    );
    await user.click(
      screen.getByRole("button", { name: "Confirmar importação" }),
    );
    await waitFor(() => expect(api.request).toHaveBeenCalledOnce());
    const sent = JSON.parse(api.request.mock.calls[0][1].body);
    expect(sent.accountAlias).toBeNull();
    expect(sent.rows).toMatchObject([{ sourceRow: 2 }]);
  });

  it("changes the visual identity only when Inter is explicitly chosen", async () => {
    const user = userEvent.setup();
    render(
      <FinancialStatementImportDialog
        open
        onOpenChange={() => {}}
        categories={categories}
        onReview={vi.fn()}
        onImported={() => {}}
      />,
    );

    expect(
      screen.getByRole("heading", { name: "Importar extrato" }),
    ).toBeTruthy();
    const inter = screen.getByRole("button", { name: /^Inter$/ });
    expect(inter.getAttribute("aria-pressed")).toBe("false");
    await user.click(inter);
    expect(
      screen.getByRole("heading", { name: "Importar extrato do Inter" }),
    ).toBeTruthy();
    expect(inter.getAttribute("aria-pressed")).toBe("true");
    await user.click(screen.getByRole("button", { name: /^Qualquer banco$/ }));
    expect(
      screen.getByRole("heading", { name: "Importar extrato" }),
    ).toBeTruthy();
    expect(inter.getAttribute("aria-pressed")).toBe("false");
    await user.click(inter);
    await user.click(screen.getByRole("button", { name: /^Cancelar$/ }));
    expect(
      screen.getByRole("heading", { name: "Importar extrato" }),
    ).toBeTruthy();
    expect(inter.getAttribute("aria-pressed")).toBe("false");
  });
  it("does not ignore selected account duplicate IDs while manual review is unresolved", () => {
    expect(
      isStatementImportRowIgnored({
        hasUnresolvedManualDuplicate: true,
        manualDuplicateEntryId: "",
        accountDuplicateEntryId: "account-duplicate",
        matchesSelectedAccount: false,
      }),
    ).toBe(false);
    expect(
      isStatementImportRowIgnored({
        alreadyImported: true,
        hasUnresolvedManualDuplicate: true,
        manualDuplicateEntryId: "",
        accountDuplicateEntryId: "account-duplicate",
        matchesSelectedAccount: false,
      }),
    ).toBe(true);
  });

  it("shows review counts without cluttering rows with helper text", async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          hash: "d".repeat(64),
          headers: ["Data", "Descrição", "Valor"],
          mapping: {
            dateColumn: 0,
            descriptionColumn: 1,
            amountColumn: 2,
            dateFormat: "DMY",
            decimalSeparator: "COMMA",
          },
          rows: [
            {
              sourceRow: 2,
              kind: "EXPENSE",
              description: "Aplicação CDB Porquinho",
              actualDate: "2026-11-14",
              amount: 2000,
              errors: [],
              categoryId: categories[2].id,
              categorySource: "suggested",
              possibleDuplicate: false,
            },
          ],
        }),
        { status: 200 },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);
    render(
      <FinancialStatementImportDialog
        open
        onOpenChange={() => {}}
        categories={categories}
        onReview={vi.fn()}
        onImported={() => {}}
      />,
    );

    fireEvent.change(
      screen.getByLabelText("Selecionar extrato CSV, XLS ou XLSX"),
      {
        target: {
          files: [new File(["synthetic"], "extrato.csv", { type: "text/csv" })],
        },
      },
    );
    await screen.findAllByLabelText("Descrição da linha 2");
    expect(screen.getByRole("dialog").textContent).toContain(
      "1 para importar · 0 associados ou ignorados · 0 para revisar",
    );
    expect(screen.queryByText("Alterar colunas")).toBeNull();
    expect(screen.queryByText("Sugestão automática — confira")).toBeNull();
    expect(screen.queryByText(/Descrições iguais/)).toBeNull();
    expect(
      screen.queryByText(/O arquivo é processado para criar a prévia/),
    ).toBeNull();
    expect(
      screen.queryByText(/contar as mesmas despesas duas vezes/),
    ).toBeNull();
  });

  it("starts with exceptions and keeps review filters separate from importing", async () => {
    const base = {
      kind: "EXPENSE",
      actualDate: "2026-11-14",
      amount: 10,
      errors: [],
      possibleDuplicate: false,
      categoryId: categories[0].id,
      categorySource: "saved",
    };
    const rows = [
      { ...base, sourceRow: 2, description: "Compra conhecida" },
      { ...base, sourceRow: 3, description: "Pix entre minhas contas" },
      {
        ...base,
        sourceRow: 4,
        description: "Estorno de tarifa",
        kind: "INCOME",
        categoryId: categories[1].id,
        reversalReview: true,
      },
      {
        ...base,
        sourceRow: 5,
        description: "Possível repetição",
        possibleDuplicate: true,
      },
      {
        ...base,
        sourceRow: 6,
        description: "Entrada registrada",
        alreadyImported: true,
      },
      {
        ...base,
        sourceRow: 7,
        description: "Compra a revisar",
        categorySource: "suggested",
      },
      {
        ...base,
        sourceRow: 8,
        description: "Coincidência manual",
        manualDuplicateCandidates: [
          { id: "manual-entry", description: "Outro registro" },
        ],
      },
    ];
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(Response.json({ hash: "h".repeat(64), rows })),
    );
    render(
      <FinancialStatementImportDialog
        open
        onOpenChange={() => {}}
        categories={categories}
        onReview={vi.fn()}
        onImported={() => {}}
      />,
    );
    fireEvent.change(
      screen.getByLabelText("Selecionar extrato CSV, XLS ou XLSX"),
      {
        target: {
          files: [new File(["fictício"], "extrato.csv", { type: "text/csv" })],
        },
      },
    );
    const all = await screen.findByRole("button", {
      name: "Ver todas as linhas",
    });
    expect(screen.getByText("Foco na revisão (5 de 7 linhas)")).toBeTruthy();
    expect(screen.queryByDisplayValue("Compra conhecida")).toBeNull();
    expect(
      screen.getAllByText(/Possível transferência entre contas/),
    ).toHaveLength(2);
    expect(screen.getAllByText(/Possível estorno/)).toHaveLength(2);
    expect(screen.getAllByText("Categoria sugerida")).toHaveLength(2);
    expect(screen.getAllByText("Categoria lembrada").length).toBeGreaterThan(0);

    await userEvent.click(all);
    expect(screen.getByText("Todas as linhas (7)")).toBeTruthy();
    expect(screen.getAllByDisplayValue("Compra conhecida")).toHaveLength(2);
    const alreadyImported = screen.getByRole("button", {
      name: "Linhas já importadas (1)",
    });
    expect(alreadyImported.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByText("Linha 6: Entrada registrada")).toBeNull();
    alreadyImported.focus();
    await userEvent.keyboard(" ");
    expect(alreadyImported.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByText("Linha 6: Entrada registrada")).toBeTruthy();

    await userEvent.click(
      screen.getByRole("button", { name: "Voltar à revisão" }),
    );
    expect(screen.queryByDisplayValue("Compra conhecida")).toBeNull();
    expect(api.request).not.toHaveBeenCalled();
  });

  it("replaces ready counts with the account-name prerequisite when a new account is blank", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(mappedPreview("Mercado", "v".repeat(64))),
    );
    render(
      <FinancialStatementImportDialog
        open
        onOpenChange={() => {}}
        categories={categories}
        onReview={vi.fn()}
        onImported={() => {}}
      />,
    );
    fireEvent.change(
      screen.getByLabelText("Selecionar extrato CSV, XLS ou XLSX"),
      {
        target: {
          files: [new File(["statement"], "extrato.csv", { type: "text/csv" })],
        },
      },
    );

    await chooseNewAccountOption();
    expect(
      screen
        .getByLabelText("Nome para reconhecer esta conta")
        .getAttribute("aria-invalid"),
    ).toBe("true");
    expect(screen.getByRole("status").textContent).toBe(
      "Informe um nome para reconhecer a nova conta e continuar.",
    );
    expect(screen.queryByText(/para importar ·/)).toBeNull();
    expect(
      screen.getByRole("button", { name: "Confirmar importação" }),
    ).toHaveProperty("disabled", true);
  });

  it("requires confirmation before using a file account label", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            hash: "a".repeat(64),
            headers: ["Data", "Descrição", "Valor"],
            accountAliases: ["Inter", "Nubank"],
            detectedAccountLabel: "Inter",
            rows: [
              {
                sourceRow: 2,
                kind: "EXPENSE",
                description: "Compra",
                actualDate: "2026-11-14",
                amount: 10,
                errors: [],
                categoryId: null,
                possibleDuplicate: true,
                possibleDuplicateAccountAliases: ["Inter"],
              },
            ],
          }),
          { status: 200 },
        ),
      ),
    );
    api.request.mockResolvedValueOnce({ importedCount: 0, skippedCount: 1 });
    render(
      <FinancialStatementImportDialog
        open
        onOpenChange={() => {}}
        categories={categories}
        onReview={vi.fn()}
        onImported={() => {}}
      />,
    );
    fireEvent.change(
      screen.getByLabelText("Selecionar extrato CSV, XLS ou XLSX"),
      {
        target: {
          files: [new File(["statement"], "extrato.csv", { type: "text/csv" })],
        },
      },
    );

    expect(await openAccountOptions()).toBeTruthy();
    expect(
      screen.getByRole("combobox", { name: "Conta para comparação" })
        .textContent,
    ).toContain("Continuar sem vincular");
    expect(
      screen.getByRole("button", { name: "Confirmar importação" }),
    ).toHaveProperty("disabled", true);
    await chooseFileAccountSuggestion("Inter");
    expect(screen.getByRole("dialog").textContent).toContain(
      "0 para importar · 1 associados ou ignorados · 0 para revisar",
    );
    await userEvent.click(
      screen.getByRole("button", { name: "Confirmar importação" }),
    );
    await waitFor(() => expect(api.request).toHaveBeenCalledOnce());
    const confirmation = JSON.parse(api.request.mock.calls[0][1].body) as {
      accountAlias: string;
    };
    expect(confirmation.accountAlias).toBe("Inter");
  });

  it.each([
    { complete: true, expires: false },
    { complete: false, expires: false },
    { complete: true, expires: true },
  ])(
    "only offers a reusable original for a complete unexpired confirmed import (%j)",
    async ({ complete, expires }) => {
      const file = new File(["synthetic only"], "full-period.csv", {
        type: "text/csv",
      });
      const entriesByMonth = { "2026-11": ["known-entry"] };
      vi.stubGlobal(
        "fetch",
        vi.fn().mockResolvedValueOnce(
          Response.json({
            hash: "b".repeat(64),
            headers: ["Data", "Descrição", "Valor"],
            accountAliases: ["Inter"],
            detectedAccountLabel: "Inter",
            declaredPeriod: {
              start: "2026-11-01",
              end: complete ? "2026-11-30" : "2026-11-28",
            },
            rows: [
              {
                sourceRow: 4,
                kind: "EXPENSE",
                description: "Fictício",
                actualDate: "2026-11-14",
                amount: 10,
                errors: [],
                categoryId: categories[0].id,
                possibleDuplicate: false,
              },
            ],
          }),
        ),
      );
      let resolveImport!: (value: unknown) => void;
      api.request.mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveImport = resolve;
          }),
      );
      const onImported = vi.fn();
      const onReview = vi.fn();
      render(
        <FinancialStatementImportDialog
          open
          onOpenChange={vi.fn()}
          categories={categories}
          retainReviewStatement
          onImported={onImported}
          onReview={onReview}
        />,
      );
      fireEvent.change(
        screen.getByLabelText("Selecionar extrato CSV, XLS ou XLSX"),
        { target: { files: [file] } },
      );
      await openAccountOptions();
      expect(onImported).not.toHaveBeenCalled();
      await chooseFileAccountSuggestion("Inter");
      await userEvent.click(
        screen.getByRole("button", { name: "Confirmar importação" }),
      );
      expect(onImported).not.toHaveBeenCalled();
      const timers = expires ? vi.spyOn(window, "setTimeout") : null;
      resolveImport({
        importedCount: 1,
        alreadyImportedCount: 0,
        duplicateCount: 0,
        pendingReviewCount: 0,
        entriesByMonth,
      });
      await screen.findByRole("heading", { name: "Importação concluída" });
      if (complete) {
        expect(onImported).toHaveBeenCalledExactlyOnceWith(
          expect.objectContaining({ file, account: "Inter", month: "2026-11" }),
        );
      } else {
        expect(onImported).toHaveBeenCalledExactlyOnceWith();
      }
      if (timers) {
        // Run the scheduled release exactly as the browser timer would, without
        // leaving a real five-minute delay in the test suite.
        const release = timers.mock.calls.find(
          ([, timeout]) =>
            typeof timeout === "number" &&
            timeout >= 299_000 &&
            timeout <= 300_000,
        )?.[0];
        expect(release).toBeTypeOf("function");
        timers.mockRestore();
        act(() => (release as () => void)());
      }
      await userEvent.click(
        screen.getByRole("button", { name: "Conferir lançamentos" }),
      );
      const expected = { month: "2026-11", entriesByMonth };
      if (complete && !expires)
        expect(onReview).toHaveBeenCalledExactlyOnceWith(
          expected,
          onImported.mock.calls[0][0],
        );
      else expect(onReview).toHaveBeenCalledExactlyOnceWith(expected);
    },
  );

  it("lets the user choose an existing account when the file has no identifier", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            hash: "b".repeat(64),
            headers: ["Data", "Descrição", "Valor"],
            accountAliases: ["Inter", "Nubank"],
            rows: [
              {
                sourceRow: 2,
                kind: "EXPENSE",
                description: "Compra",
                actualDate: "2026-11-14",
                amount: 10,
                errors: [],
                categoryId: null,
                possibleDuplicate: true,
                possibleDuplicateAccountAliases: ["Inter"],
              },
            ],
          }),
          { status: 200 },
        ),
      ),
    );
    api.request.mockResolvedValueOnce({ importedCount: 0, skippedCount: 1 });
    render(
      <FinancialStatementImportDialog
        open
        onOpenChange={() => {}}
        categories={categories}
        onReview={vi.fn()}
        onImported={() => {}}
      />,
    );
    fireEvent.change(
      screen.getByLabelText("Selecionar extrato CSV, XLS ou XLSX"),
      {
        target: {
          files: [new File(["statement"], "extrato.csv", { type: "text/csv" })],
        },
      },
    );
    await screen.findByText(
      "Alguns lançamentos parecem repetidos. Compare com uma conta já usada ou confira as linhas sinalizadas.",
    );
    await chooseSavedAccount("Inter");
    expect(screen.getByRole("dialog").textContent).toContain(
      "0 para importar · 1 associados ou ignorados · 0 para revisar",
    );
    await userEvent.click(
      screen.getByRole("button", { name: "Confirmar importação" }),
    );
    await waitFor(() => expect(api.request).toHaveBeenCalledOnce());
    const confirmation = JSON.parse(api.request.mock.calls[0][1].body) as {
      accountAlias: string;
    };
    expect(confirmation.accountAlias).toBe("Inter");
  });

  it("counts a duplicate in the other account candidates when that account is selected", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            hash: "r".repeat(64),
            headers: ["Data", "Descrição", "Valor"],
            accountAliases: ["Inter", "Nubank"],
            rows: [
              {
                sourceRow: 2,
                kind: "EXPENSE",
                description: "Compra",
                actualDate: "2026-11-14",
                amount: 10,
                errors: [],
                categoryId: null,
                possibleDuplicate: true,
                possibleDuplicateAccountAliases: ["Nubank"],
                otherPossibleDuplicateAccountAliases: ["Inter"],
              },
            ],
          }),
          { status: 200 },
        ),
      ),
    );
    api.request.mockResolvedValueOnce({ importedCount: 0, skippedCount: 1 });
    render(
      <FinancialStatementImportDialog
        open
        onOpenChange={() => {}}
        categories={categories}
        onReview={vi.fn()}
        onImported={() => {}}
      />,
    );
    fireEvent.change(
      screen.getByLabelText("Selecionar extrato CSV, XLS ou XLSX"),
      {
        target: {
          files: [new File(["statement"], "extrato.csv", { type: "text/csv" })],
        },
      },
    );

    await chooseSavedAccount("Inter");
    expect(screen.getByRole("dialog").textContent).toContain(
      "0 para importar · 1 associados ou ignorados · 0 para revisar",
    );
    expect(
      screen.getByRole("button", { name: "Confirmar importação" }),
    ).toHaveProperty("disabled", false);
  });

  it("clears a duplicate choice after the transaction date changes", async () => {
    const duplicateId = "11111111-1111-4111-8111-111111111111";
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            hash: "t".repeat(64),
            headers: ["Data", "Descrição", "Valor"],
            accountAliases: ["Inter"],
            rows: [
              {
                sourceRow: 2,
                kind: "EXPENSE",
                description: "Compra",
                actualDate: "2026-11-14",
                amount: 10,
                errors: [],
                categoryId: categories[0].id,
                possibleDuplicate: true,
                possibleDuplicateAccountAliases: [""],
                otherPossibleDuplicateAccountAliases: ["Inter"],
                accountDuplicateCandidates: [
                  { entryId: duplicateId, accountAlias: "" },
                ],
              },
            ],
          }),
          { status: 200 },
        ),
      ),
    );
    api.request.mockResolvedValueOnce({ importedCount: 1, skippedCount: 0 });
    render(
      <FinancialStatementImportDialog
        open
        onOpenChange={() => {}}
        categories={categories}
        onReview={vi.fn()}
        onImported={() => {}}
      />,
    );
    fireEvent.change(
      screen.getByLabelText("Selecionar extrato CSV, XLS ou XLSX"),
      {
        target: {
          files: [new File(["statement"], "extrato.csv", { type: "text/csv" })],
        },
      },
    );

    await chooseSavedAccount("Inter");
    const user = userEvent.setup();
    await user.click(
      screen.getAllByRole("combobox", {
        name: "Revisão da duplicidade da linha 2",
      })[0],
    );
    await user.click(
      await screen.findByRole("option", {
        name: "É a mesma movimentação sem conta identificada",
      }),
    );
    expect(screen.getByRole("dialog").textContent).toContain(
      "0 para importar · 1 associados ou ignorados · 0 para revisar",
    );

    fireEvent.change(screen.getAllByLabelText("Data da linha 2")[0], {
      target: { value: "15/11/2026" },
    });
    expect(screen.getByRole("dialog").textContent).toContain(
      "1 para importar · 0 associados ou ignorados · 0 para revisar",
    );
    expect(screen.queryByText("Será ignorada como duplicidade.")).toBeNull();
    await user.click(
      screen.getByRole("button", { name: "Confirmar importação" }),
    );
    await waitFor(() => expect(api.request).toHaveBeenCalledOnce());
    const confirmation = JSON.parse(api.request.mock.calls[0][1].body) as {
      rows: Array<{
        accountDuplicateEntryId: string | null;
        actualDate: string;
      }>;
    };
    expect(confirmation.rows[0]).toMatchObject({
      accountDuplicateEntryId: null,
      actualDate: "2026-11-15",
    });
  });

  it("keeps an unresolved manual match in the review count despite a selected account match", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            hash: "s".repeat(64),
            headers: ["Data", "Descrição", "Valor"],
            accountAliases: ["Inter", "Nubank"],
            rows: [
              {
                sourceRow: 2,
                kind: "EXPENSE",
                description: "Compra",
                actualDate: "2026-11-14",
                amount: 10,
                errors: [],
                categoryId: null,
                possibleDuplicate: true,
                possibleDuplicateAccountAliases: ["Inter"],
                manualDuplicateCandidates: [
                  { id: "manual-match", description: "Compra cadastrada" },
                ],
              },
            ],
          }),
          { status: 200 },
        ),
      ),
    );
    render(
      <FinancialStatementImportDialog
        open
        onOpenChange={() => {}}
        categories={categories}
        onReview={vi.fn()}
        onImported={() => {}}
      />,
    );
    fireEvent.change(
      screen.getByLabelText("Selecionar extrato CSV, XLS ou XLSX"),
      {
        target: {
          files: [new File(["statement"], "extrato.csv", { type: "text/csv" })],
        },
      },
    );

    await chooseSavedAccount("Inter");
    expect(screen.getByRole("dialog").textContent).toContain(
      "0 para importar · 0 associados ou ignorados · 1 para revisar",
    );
    expect(screen.queryByText("Será ignorada como duplicidade.")).toBeNull();
    expect(
      screen.getByRole("button", { name: "Confirmar importação" }),
    ).toHaveProperty("disabled", true);
    const user = userEvent.setup();
    await user.click(
      screen.getAllByRole("combobox", {
        name: "Possível duplicidade da linha 2",
      })[0],
    );
    await user.click(
      await screen.findByRole("option", {
        name: "É o mesmo: Compra cadastrada",
      }),
    );
    expect(screen.getByRole("dialog").textContent).toContain(
      "0 para importar · 1 associados ou ignorados · 0 para revisar",
    );
    expect(screen.getAllByText("Será ignorada como duplicidade.")).toHaveLength(
      2,
    );
  });

  it("offers a detected label as a suggestion when it matches no saved alias", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            hash: "q".repeat(64),
            headers: ["Data", "Descrição", "Valor"],
            detectedAccountLabel: "Banco Inter",
            rows: [
              {
                sourceRow: 2,
                kind: "EXPENSE",
                description: "Compra",
                actualDate: "2026-11-14",
                amount: 10,
                errors: [],
                categoryId: categories[0].id,
                possibleDuplicate: false,
              },
            ],
          }),
          { status: 200 },
        ),
      ),
    );
    api.request.mockResolvedValueOnce({ importedCount: 1, skippedCount: 0 });
    render(
      <FinancialStatementImportDialog
        open
        onOpenChange={() => {}}
        categories={categories}
        onReview={vi.fn()}
        onImported={() => {}}
      />,
    );
    fireEvent.change(
      screen.getByLabelText("Selecionar extrato CSV, XLS ou XLSX"),
      {
        target: {
          files: [new File(["statement"], "extrato.csv", { type: "text/csv" })],
        },
      },
    );

    expect(await openAccountOptions()).toBeTruthy();
    expect(
      screen.getByRole("combobox", { name: "Conta para comparação" })
        .textContent,
    ).toContain("Continuar sem vincular");
    await chooseFileAccountSuggestion("Banco Inter");
    await userEvent.click(
      screen.getByRole("button", { name: "Confirmar importação" }),
    );
    await waitFor(() => expect(api.request).toHaveBeenCalledOnce());
    const confirmation = JSON.parse(api.request.mock.calls[0][1].body) as {
      accountAlias: string;
    };
    expect(confirmation.accountAlias).toBe("Banco Inter");
  });

  it("shows the server rejection when a card statement is uploaded", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            message: "A importação de extratos de cartão não está disponível.",
          }),
          { status: 400 },
        ),
      ),
    );
    render(
      <FinancialStatementImportDialog
        open
        onOpenChange={() => {}}
        categories={categories}
        onReview={vi.fn()}
        onImported={() => {}}
      />,
    );
    fireEvent.change(
      screen.getByLabelText("Selecionar extrato CSV, XLS ou XLSX"),
      {
        target: {
          files: [
            new File(["statement"], "cartao-inter.csv", { type: "text/csv" }),
          ],
        },
      },
    );

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        "A importação de extratos de cartão não está disponível.",
      ),
    );
  });

  it.each([null, "2026-11", "2026-12"])(
    "maps an Inter-like statement and keeps a guided review in %s",
    async (keepReviewMonth) => {
      const user = userEvent.setup();
      const fetchMock = vi.fn().mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            hash: "a".repeat(64),
            headers: ["Data Lançamento", "Descrição", "Valor", "Saldo"],
            mapping: {
              dateColumn: 0,
              descriptionColumn: 1,
              amountColumn: 2,
              dateFormat: "DMY",
              decimalSeparator: "COMMA",
            },
            rows: [
              {
                sourceRow: 7,
                kind: "EXPENSE",
                description: "Mercado",
                actualDate: "2026-11-14",
                amount: 10.5,
                errors: [],
                possibleDuplicate: false,
              },
            ],
          }),
          { status: 200 },
        ),
      );
      vi.stubGlobal("fetch", fetchMock);
      api.request.mockResolvedValue({
        importedCount: 1,
        alreadyImportedCount: 1,
        duplicateCount: 2,
        pendingReviewCount: 1,
        entriesByMonth: { "2026-11": ["entry-1"] },
      });
      const onReview = vi.fn();
      const onOpenChange = vi.fn();
      render(
        <FinancialStatementImportDialog
          open
          onOpenChange={onOpenChange}
          keepReviewMonth={keepReviewMonth}
          categories={categories}
          onReview={onReview}
          renderMonthSummary={(month) => <span>Resumo: {month}</span>}
          onImported={() => {}}
        />,
      );

      const file = new File(["synthetic statement"], "extrato.csv", {
        type: "text/csv",
      });
      fireEvent.change(
        screen.getByLabelText("Selecionar extrato CSV, XLS ou XLSX"),
        { target: { files: [file] } },
      );
      await screen.findAllByRole("textbox", { name: "Descrição da linha 7" });
      expect(firstMatch(screen.getAllByDisplayValue("Mercado"))).toBeTruthy();
      expect(
        firstMatch(screen.getAllByDisplayValue("14/11/2026")),
      ).toBeTruthy();
      expect(api.request).not.toHaveBeenCalled();
      fireEvent.change(
        firstMatch(screen.getAllByLabelText("Data da linha 7")),
        {
          target: { value: "15112026" },
        },
      );
      expect(
        firstMatch(screen.getAllByDisplayValue("15/11/2026")),
      ).toBeTruthy();

      await user.click(
        firstMatch(
          screen.getAllByRole("combobox", { name: "Categoria da linha 7" }),
        ),
      );
      await user.click(
        await screen.findByRole("option", { name: "Alimentação" }),
      );
      await user.click(
        screen.getByRole("button", { name: "Confirmar importação" }),
      );

      await waitFor(() =>
        expect(api.request).toHaveBeenCalledWith(
          "/api/financial-statement-import/confirm",
          expect.objectContaining({ method: "POST" }),
          "Não foi possível confirmar o resultado da importação.",
        ),
      );
      const confirmation = JSON.parse(api.request.mock.calls[0][1].body) as {
        rows: Array<{ actualDate: string }>;
      };
      expect(confirmation.rows[0]?.actualDate).toBe("2026-11-15");
      expect(fetchMock).toHaveBeenCalledTimes(1);
      const heading = await screen.findByRole("heading", {
        name: "Importação concluída",
      });
      expect(document.activeElement).toBe(heading);
      if (keepReviewMonth) {
        expect(screen.queryByText("Resumo: 2026-11")).toBeNull();
        expect(
          Boolean(
            screen.queryByText(
              "Este extrato não trouxe novos lançamentos para o mês em revisão.",
            ),
          ),
        ).toBe(keepReviewMonth !== "2026-11");
      } else expect(screen.getByText("Resumo: 2026-11")).toBeTruthy();
      expect(
        screen.getByText("Já existiam ou foram associados").nextElementSibling
          ?.textContent,
      ).toBe("3");
      expect(
        screen.getByText("Dos novos, para revisar").nextElementSibling
          ?.textContent,
      ).toBe("1");
      expect(
        screen.queryByRole("button", { name: "Confirmar importação" }),
      ).toBeNull();
      if (keepReviewMonth) {
        await user.click(screen.getByRole("button", { name: "Voltar ao mês" }));
        expect(onReview).not.toHaveBeenCalled();
        expect(onOpenChange).toHaveBeenCalledWith(false);
      } else {
        await user.click(
          screen.getByRole("button", { name: "Conferir lançamentos" }),
        );
        expect(onReview).toHaveBeenCalledWith({
          month: "2026-11",
          entriesByMonth: { "2026-11": ["entry-1"] },
        });
      }
      expect(api.request).toHaveBeenCalledTimes(1);
    },
  );

  it("ignores a duplicate only after matching the selected account", async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          hash: "b".repeat(64),
          headers: [],
          mapping: {
            dateColumn: 0,
            descriptionColumn: 1,
            amountColumn: 2,
            dateFormat: "DMY",
            decimalSeparator: "COMMA",
          },
          rows: [
            {
              sourceRow: 2,
              kind: "EXPENSE",
              description: "Compra",
              actualDate: "2026-11-14",
              amount: 10,
              errors: [],
              possibleDuplicate: true,
              possibleDuplicateAccountAliases: ["Inter"],
            },
          ],
        }),
        { status: 200 },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);
    api.request.mockResolvedValueOnce({ importedCount: 0, skippedCount: 1 });
    render(
      <FinancialStatementImportDialog
        open
        onOpenChange={() => {}}
        categories={categories}
        onReview={vi.fn()}
        onImported={() => {}}
      />,
    );
    const file = new File(["synthetic statement"], "extrato.xlsx");
    fireEvent.change(
      screen.getByLabelText("Selecionar extrato CSV, XLS ou XLSX"),
      { target: { files: [file] } },
    );
    await chooseNewAccount("inter");
    expect(
      await screen.findAllByText("Será ignorada como duplicidade."),
    ).toHaveLength(2);
    expect(
      (
        screen.getByRole("button", {
          name: "Confirmar importação",
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(false);
    fireEvent.click(
      screen.getByRole("button", { name: "Confirmar importação" }),
    );
    await waitFor(() =>
      expect(api.request).toHaveBeenCalledWith(
        "/api/financial-statement-import/confirm",
        expect.objectContaining({ method: "POST" }),
        "Não foi possível confirmar o resultado da importação.",
      ),
    );
    const confirmation = JSON.parse(api.request.mock.calls[0][1].body) as {
      rows: Array<Record<string, unknown>>;
    };
    expect(confirmation.rows).toEqual([
      expect.objectContaining({ sourceRow: 2, categoryId: null }),
    ]);
    expect(confirmation.rows[0]).not.toHaveProperty("possibleDuplicate");
  });

  it("marks each confirmed same-account duplicate for automatic skipping", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            hash: "p".repeat(64),
            headers: [],
            accountAliases: ["Inter"],
            mapping: {
              dateColumn: 0,
              descriptionColumn: 1,
              amountColumn: 2,
              dateFormat: "DMY",
              decimalSeparator: "COMMA",
            },
            rows: [2, 3].map((sourceRow) => ({
              sourceRow,
              kind: "EXPENSE",
              description: "Compra",
              actualDate: "2026-11-14",
              amount: 10,
              errors: [],
              possibleDuplicate: true,
              possibleDuplicateAccountAliases: ["Inter"],
            })),
          }),
          { status: 200 },
        ),
      ),
    );
    render(
      <FinancialStatementImportDialog
        open
        onOpenChange={() => {}}
        categories={categories}
        onReview={vi.fn()}
        onImported={() => {}}
      />,
    );
    fireEvent.change(
      screen.getByLabelText("Selecionar extrato CSV, XLS ou XLSX"),
      {
        target: {
          files: [new File(["statement"], "extrato.csv", { type: "text/csv" })],
        },
      },
    );
    await chooseNewAccount("Inter");

    expect(
      await screen.findAllByText("Será ignorada como duplicidade."),
    ).toHaveLength(4);
  });

  it.each([0, 1])(
    "lets the user link a bank row to a matching manual entry in rendering %s",
    async (selectorIndex) => {
      vi.stubGlobal(
        "fetch",
        vi.fn().mockResolvedValue(
          new Response(
            JSON.stringify({
              hash: "m".repeat(64),
              headers: [],
              mapping: {
                dateColumn: 0,
                descriptionColumn: 1,
                amountColumn: 2,
                dateFormat: "DMY",
                decimalSeparator: "COMMA",
              },
              rows: [
                {
                  sourceRow: 2,
                  kind: "EXPENSE",
                  description: "Luz",
                  actualDate: "2026-11-14",
                  amount: 10,
                  categoryId: categories[0].id,
                  errors: [],
                  manualDuplicateCandidates: [
                    {
                      id: "11111111-1111-4111-8111-111111111111",
                      description: "Conta de luz",
                    },
                  ],
                },
              ],
            }),
            { status: 200 },
          ),
        ),
      );
      api.request.mockResolvedValueOnce({ importedCount: 0, skippedCount: 1 });
      render(
        <FinancialStatementImportDialog
          open
          onOpenChange={() => {}}
          categories={categories}
          onReview={vi.fn()}
          onImported={() => {}}
        />,
      );
      fireEvent.change(
        screen.getByLabelText("Selecionar extrato CSV, XLS ou XLSX"),
        {
          target: {
            files: [
              new File(["statement"], "extrato.csv", { type: "text/csv" }),
            ],
          },
        },
      );
      const reviewSelectors = await screen.findAllByRole("combobox", {
        name: "Possível duplicidade da linha 2",
      });
      await userEvent.click(reviewSelectors[selectorIndex]);
      await userEvent.click(
        await screen.findByRole("option", { name: "É o mesmo: Conta de luz" }),
      );
      await userEvent.click(
        screen.getByRole("button", { name: "Confirmar importação" }),
      );

      await waitFor(() => expect(api.request).toHaveBeenCalledOnce());
      const confirmation = JSON.parse(api.request.mock.calls[0][1].body) as {
        rows: Array<{ manualDuplicateEntryId: string | null }>;
      };
      expect(confirmation.rows[0]?.manualDuplicateEntryId).toBe(
        "11111111-1111-4111-8111-111111111111",
      );
    },
  );

  it.each([0, 1])(
    "lets the user keep a manual candidate as a distinct movement in rendering %s",
    async (selectorIndex) => {
      vi.stubGlobal(
        "fetch",
        vi.fn().mockResolvedValue(
          new Response(
            JSON.stringify({
              hash: "x".repeat(64),
              headers: [],
              mapping: {
                dateColumn: 0,
                descriptionColumn: 1,
                amountColumn: 2,
                dateFormat: "DMY",
                decimalSeparator: "COMMA",
              },
              rows: [
                {
                  sourceRow: 2,
                  kind: "EXPENSE",
                  description: "Conta de luz",
                  actualDate: "2026-11-14",
                  amount: 219.64,
                  categoryId: categories[0].id,
                  errors: [],
                  manualDuplicateCandidates: [
                    {
                      id: "11111111-1111-4111-8111-111111111111",
                      description: "Luz manual",
                    },
                  ],
                },
              ],
            }),
            { status: 200 },
          ),
        ),
      );
      api.request.mockResolvedValueOnce({ importedCount: 1 });
      const user = userEvent.setup();
      render(
        <FinancialStatementImportDialog
          open
          onOpenChange={() => {}}
          categories={categories}
          onReview={vi.fn()}
          onImported={() => {}}
        />,
      );
      fireEvent.change(
        screen.getByLabelText("Selecionar extrato CSV, XLS ou XLSX"),
        {
          target: {
            files: [
              new File(["statement"], "extrato.csv", { type: "text/csv" }),
            ],
          },
        },
      );
      const selectors = await screen.findAllByRole("combobox", {
        name: "Possível duplicidade da linha 2",
      });
      await user.click(selectors[selectorIndex]);
      await user.click(
        await screen.findByRole("option", {
          name: "São movimentos diferentes",
        }),
      );
      await user.click(
        screen.getByRole("button", { name: "Confirmar importação" }),
      );

      await waitFor(() => expect(api.request).toHaveBeenCalledOnce());
      const confirmation = JSON.parse(api.request.mock.calls[0][1].body) as {
        rows: Array<{
          manualDuplicateEntryId: string | null;
          confirmedDistinct: boolean;
        }>;
      };
      expect(confirmation.rows[0]).toMatchObject({
        manualDuplicateEntryId: null,
        confirmedDistinct: true,
      });
    },
  );

  it.each([0, 1])(
    "allows a suspected duplicate to be confirmed as different in rendering %s",
    async (selectorIndex) => {
      vi.stubGlobal(
        "fetch",
        vi.fn().mockResolvedValue(
          new Response(
            JSON.stringify({
              hash: "u".repeat(64),
              headers: [],
              mapping: {
                dateColumn: 0,
                descriptionColumn: 1,
                amountColumn: 2,
                dateFormat: "DMY",
                decimalSeparator: "COMMA",
              },
              rows: [
                {
                  sourceRow: 2,
                  kind: "EXPENSE",
                  description: "Luz",
                  actualDate: "2026-11-14",
                  amount: 10,
                  categoryId: categories[0].id,
                  errors: [],
                  possibleDuplicate: true,
                  possibleDuplicateAccountAliases: [""],
                },
              ],
            }),
            { status: 200 },
          ),
        ),
      );
      api.request.mockResolvedValueOnce({ importedCount: 1, skippedCount: 0 });
      render(
        <FinancialStatementImportDialog
          open
          onOpenChange={() => {}}
          categories={categories}
          onReview={vi.fn()}
          onImported={() => {}}
        />,
      );
      fireEvent.change(
        screen.getByLabelText("Selecionar extrato CSV, XLS ou XLSX"),
        {
          target: {
            files: [
              new File(["statement"], "extrato.csv", { type: "text/csv" }),
            ],
          },
        },
      );
      const reviewSelectors = await screen.findAllByRole("combobox", {
        name: "Revisão da duplicidade da linha 2",
      });
      await userEvent.click(reviewSelectors[selectorIndex]);
      await userEvent.click(
        await screen.findByRole("option", { name: "É um movimento diferente" }),
      );
      await userEvent.click(
        screen.getByRole("button", { name: "Confirmar importação" }),
      );

      await waitFor(() => expect(api.request).toHaveBeenCalledOnce());
      const confirmation = JSON.parse(api.request.mock.calls[0][1].body) as {
        rows: Array<{ confirmedDistinct: boolean }>;
      };
      expect(confirmation.rows[0]?.confirmedDistinct).toBe(true);
    },
  );

  it.each([0, 1])(
    "links a legacy account movement without an alias after explicit review in rendering %s",
    async (selectorIndex) => {
      vi.stubGlobal(
        "fetch",
        vi.fn().mockResolvedValue(
          new Response(
            JSON.stringify({
              hash: "l".repeat(64),
              headers: [],
              accountAliases: [],
              mapping: {
                dateColumn: 0,
                descriptionColumn: 1,
                amountColumn: 2,
                dateFormat: "DMY",
                decimalSeparator: "COMMA",
              },
              rows: [
                {
                  sourceRow: 2,
                  kind: "EXPENSE",
                  description: "Mercado",
                  actualDate: "2026-11-14",
                  amount: 12.5,
                  errors: [],
                  categoryId: null,
                  possibleDuplicate: true,
                  possibleDuplicateAccountAliases: [""],
                  accountDuplicateCandidates: [
                    {
                      entryId: "11111111-1111-4111-8111-111111111111",
                      accountAlias: "",
                    },
                  ],
                },
              ],
            }),
            { status: 200 },
          ),
        ),
      );
      api.request.mockResolvedValueOnce({
        importedCount: 0,
        duplicateCount: 1,
      });
      const user = userEvent.setup();
      render(
        <FinancialStatementImportDialog
          open
          onOpenChange={() => {}}
          categories={categories}
          onReview={vi.fn()}
          onImported={() => {}}
        />,
      );
      fireEvent.change(
        screen.getByLabelText("Selecionar extrato CSV, XLS ou XLSX"),
        {
          target: {
            files: [
              new File(["statement"], "extrato.csv", { type: "text/csv" }),
            ],
          },
        },
      );
      await screen.findAllByRole("textbox", { name: "Descrição da linha 2" });
      const selectors = await screen.findAllByRole("combobox", {
        name: "Revisão da duplicidade da linha 2",
      });
      await user.click(selectors[selectorIndex]);
      await user.click(
        await screen.findByRole("option", {
          name: "É a mesma movimentação sem conta identificada",
        }),
      );
      const confirmButton = screen.getByRole("button", {
        name: "Confirmar importação",
      });
      expect(confirmButton).toHaveProperty("disabled", true);
      await chooseNewAccount("Inter");
      expect(confirmButton).toHaveProperty("disabled", false);
      await user.click(confirmButton);

      await waitFor(() => expect(api.request).toHaveBeenCalledOnce());
      const confirmation = JSON.parse(api.request.mock.calls[0][1].body) as {
        accountAlias: string;
        rows: Array<{
          accountDuplicateEntryId: string | null;
          categoryId: string | null;
        }>;
      };
      expect(confirmation.accountAlias).toBe("Inter");
      expect(confirmation.rows[0]).toMatchObject({
        accountDuplicateEntryId: "11111111-1111-4111-8111-111111111111",
        categoryId: null,
      });
    },
  );

  it("does not submit included rows that still need a category", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(mappedPreview("Mercado", "n".repeat(64))),
    );
    render(
      <FinancialStatementImportDialog
        open
        onOpenChange={() => {}}
        categories={categories}
        onReview={vi.fn()}
        onImported={() => {}}
      />,
    );
    fireEvent.change(
      screen.getByLabelText("Selecionar extrato CSV, XLS ou XLSX"),
      {
        target: {
          files: [new File(["statement"], "extrato.csv", { type: "text/csv" })],
        },
      },
    );
    await screen.findAllByLabelText("Descrição da linha 2");
    const submit = screen.getByRole("button", {
      name: "Confirmar importação",
    }) as HTMLButtonElement;
    expect(submit.disabled).toBe(true);
    submit.removeAttribute("disabled");
    fireEvent.click(submit);

    expect(api.request).not.toHaveBeenCalled();
    expect(
      screen.getAllByText("Escolha uma categoria.").length,
    ).toBeGreaterThan(0);
  });

  it("shows reversal review guidance in desktop and narrow-screen rows", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            hash: "r".repeat(64),
            headers: [],
            mapping: {
              dateColumn: 0,
              descriptionColumn: 1,
              amountColumn: 2,
              dateFormat: "DMY",
              decimalSeparator: "COMMA",
            },
            rows: [
              {
                sourceRow: 2,
                kind: "INCOME",
                description: "Estorno compra",
                actualDate: "2026-11-14",
                amount: 10,
                errors: [],
                categoryId: categories[1].id,
                reversalReview: true,
              },
            ],
          }),
          { status: 200 },
        ),
      ),
    );
    render(
      <FinancialStatementImportDialog
        open
        onOpenChange={() => {}}
        categories={categories}
        onReview={vi.fn()}
        onImported={() => {}}
      />,
    );
    fireEvent.change(
      screen.getByLabelText("Selecionar extrato CSV, XLS ou XLSX"),
      {
        target: {
          files: [new File(["statement"], "extrato.csv", { type: "text/csv" })],
        },
      },
    );

    expect(
      await screen.findByText(
        "Possível estorno ou reembolso. Será salvo para revisão, sem contar como renda.",
      ),
    ).toBeTruthy();
    expect(
      screen.getByText(
        "Possível estorno/reembolso. Não será renda até ser conferido.",
      ),
    ).toBeTruthy();
  });

  it("keeps the narrow-screen review usable without horizontal table scrolling", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(mappedPreview("Mercado", "d".repeat(64))),
    );
    render(
      <FinancialStatementImportDialog
        open
        onOpenChange={() => {}}
        categories={categories}
        onReview={vi.fn()}
        onImported={() => {}}
      />,
    );

    fireEvent.change(
      screen.getByLabelText("Selecionar extrato CSV, XLS ou XLSX"),
      {
        target: {
          files: [new File(["statement"], "extrato.csv", { type: "text/csv" })],
        },
      },
    );

    const mobileRow = await screen.findByRole("article");
    expect(within(mobileRow).getByLabelText("Importar linha 2")).toBeTruthy();
    expect(
      within(mobileRow).getByLabelText("Descrição da linha 2"),
    ).toBeTruthy();
    expect(within(mobileRow).getByLabelText("Data da linha 2")).toBeTruthy();
    expect(within(mobileRow).getByLabelText("Valor da linha 2")).toBeTruthy();
    await user.click(
      within(mobileRow).getByRole("combobox", {
        name: "Categoria da linha 2",
      }),
    );
    await user.click(
      await screen.findByRole("option", { name: "Alimentação" }),
    );
    expect(
      within(mobileRow).getByRole("combobox", {
        name: "Categoria da linha 2",
      }).textContent,
    ).toContain("Alimentação");

    fireEvent.change(within(mobileRow).getByLabelText("Data da linha 2"), {
      target: { value: "3" },
    });
    expect(
      (within(mobileRow).getByLabelText("Data da linha 2") as HTMLInputElement)
        .value,
    ).toBe("3");
    await user.click(
      within(mobileRow).getByRole("combobox", { name: "Tipo da linha 2" }),
    );
    await user.click(await screen.findByRole("option", { name: "Entrada" }));
    expect(
      within(mobileRow).getByRole("combobox", {
        name: "Categoria da linha 2",
      }).textContent,
    ).toContain("Selecione");
    const mobileDescription = within(mobileRow).getByLabelText(
      "Descrição da linha 2",
    );
    fireEvent.change(mobileDescription, { target: { value: "" } });
    fireEvent.change(mobileDescription, {
      target: { value: "Renda mensal" },
    });
    fireEvent.change(within(mobileRow).getByLabelText("Valor da linha 2"), {
      target: { value: "abc" },
    });
    expect(
      (within(mobileRow).getByLabelText("Valor da linha 2") as HTMLInputElement)
        .value,
    ).toBe("");
    fireEvent.change(within(mobileRow).getByLabelText("Valor da linha 2"), {
      target: { value: "12,50" },
    });
    expect(
      (within(mobileRow).getByLabelText("Valor da linha 2") as HTMLInputElement)
        .value,
    ).toBe("12.5");
    await user.click(within(mobileRow).getByLabelText("Importar linha 2"));
    expect(
      (
        within(mobileRow).getByLabelText("Importar linha 2") as HTMLElement
      ).getAttribute("data-state"),
    ).toBe("unchecked");

    const dialog = screen.getByRole("dialog");
    expect(dialog.className).toContain("overflow-x-hidden");
    expect(dialog.className).toContain("w-[calc(100vw-2rem)]");
  });

  it("sends an invalid ISO date as unavailable instead of normalizing it", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            hash: "k".repeat(64),
            rows: [
              {
                sourceRow: 2,
                kind: "EXPENSE",
                description: "Mercado",
                actualDate: "2026-02-30",
                amount: 10,
                errors: [],
                possibleDuplicate: false,
              },
            ],
          }),
          { status: 200 },
        ),
      ),
    );
    api.request.mockResolvedValueOnce({});
    render(
      <FinancialStatementImportDialog
        open
        onOpenChange={() => {}}
        categories={categories}
        onReview={vi.fn()}
        onImported={() => {}}
      />,
    );
    fireEvent.change(
      screen.getByLabelText("Selecionar extrato CSV, XLS ou XLSX"),
      {
        target: {
          files: [new File(["statement"], "extrato.csv", { type: "text/csv" })],
        },
      },
    );
    await screen.findAllByLabelText("Descrição da linha 2");
    expect(
      firstMatch(screen.getAllByLabelText("Data da linha 2")),
    ).toHaveProperty("value", "30/02/2026");
    await user.click(
      firstMatch(
        screen.getAllByRole("combobox", { name: "Categoria da linha 2" }),
      ),
    );
    await user.click(
      await screen.findByRole("option", { name: "Alimentação" }),
    );
    await user.click(
      screen.getByRole("button", { name: "Confirmar importação" }),
    );

    await waitFor(() => expect(api.request).toHaveBeenCalledOnce());
    expect(
      JSON.parse(api.request.mock.calls[0]?.[1]?.body as string).rows[0],
    ).toMatchObject({ actualDate: null });
  });

  it("keeps the reviewed entries and an uncertain result visible after failure", async () => {
    const user = userEvent.setup();
    const pending = deferred<{ message?: string }>();
    const onOpenChange = vi.fn();
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(mappedPreview("Mercado", "l".repeat(64))),
    );
    api.request.mockImplementationOnce(() => pending.promise);
    render(
      <FinancialStatementImportDialog
        open
        onOpenChange={onOpenChange}
        categories={categories}
        onReview={vi.fn()}
        onImported={() => {}}
      />,
    );
    fireEvent.change(
      screen.getByLabelText("Selecionar extrato CSV, XLS ou XLSX"),
      {
        target: {
          files: [new File(["statement"], "extrato.csv", { type: "text/csv" })],
        },
      },
    );
    await screen.findAllByLabelText("Descrição da linha 2");
    await user.click(
      firstMatch(
        screen.getAllByRole("combobox", { name: "Categoria da linha 2" }),
      ),
    );
    await user.click(
      await screen.findByRole("option", { name: "Alimentação" }),
    );
    await user.click(
      screen.getByRole("button", { name: "Confirmar importação" }),
    );
    await user.keyboard("{Escape}");
    expect(onOpenChange).not.toHaveBeenCalled();
    pending.reject(new Error("A conexão foi interrompida."));

    expect((await screen.findByRole("alert")).textContent).toContain(
      "Confira seus lançamentos antes de tentar novamente.",
    );
    expect(screen.getByRole("alert").textContent).toContain(
      "A conexão foi interrompida.",
    );
    expect(
      (
        screen.getByRole("button", {
          name: "Confirmar importação",
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(false);
    expect(
      (
        firstMatch(
          screen.getAllByLabelText("Descrição da linha 2"),
        ) as HTMLInputElement
      ).value,
    ).toBe("Mercado");
    expect(api.request).toHaveBeenCalledTimes(1);
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("validates and corrects row dates, amounts, type, and descriptions", async () => {
    const user = userEvent.setup();
    const row = {
      sourceRow: 2,
      kind: null,
      description: "Pagamento",
      actualDate: null,
      amount: 10,
      errors: [
        "Confira a data informada.",
        "Informe a descrição.",
        "A descrição deve ter até 120 caracteres.",
        "Informe débito ou crédito.",
        "Confira os valores de débito e crédito.",
        "Confira o valor informado.",
        "O valor precisa ser maior que zero.",
        "Esta linha requer revisão manual.",
      ],
      possibleDuplicate: false,
    };
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            hash: "g".repeat(64),
            headers: ["Data", "Descrição", "Valor"],
            mapping: {
              dateColumn: 0,
              descriptionColumn: 1,
              amountColumn: 2,
              dateFormat: "DMY",
              decimalSeparator: "COMMA",
            },
            rows: [row],
          }),
          { status: 200 },
        ),
      ),
    );
    render(
      <FinancialStatementImportDialog
        open
        onOpenChange={() => {}}
        categories={categories}
        onReview={vi.fn()}
        onImported={() => {}}
      />,
    );
    fireEvent.change(
      screen.getByLabelText("Selecionar extrato CSV, XLS ou XLSX"),
      {
        target: {
          files: [new File(["statement"], "extrato.csv", { type: "text/csv" })],
        },
      },
    );
    await screen.findAllByLabelText("Descrição da linha 2");
    const date = firstMatch(screen.getAllByLabelText("Data da linha 2"));
    expect((date as HTMLInputElement).value).toBe("");
    fireEvent.change(date, { target: { value: "14112026" } });
    fireEvent.change(date, { target: { value: "" } });
    expect(screen.getAllByText("Confira a data informada.").length).toBe(2);

    fireEvent.change(date, { target: { value: "3" } });
    expect((date as HTMLInputElement).value).toBe("3");
    expect(screen.getAllByText("Confira a data informada.").length).toBe(2);
    fireEvent.change(date, { target: { value: "3102" } });
    expect((date as HTMLInputElement).value).toBe("31/02");
    fireEvent.change(date, { target: { value: "31022026" } });
    expect((date as HTMLInputElement).value).toBe("31/02/2026");
    expect(screen.getAllByText("Confira a data informada.").length).toBe(2);
    fireEvent.change(date, { target: { value: "15112026" } });
    expect((date as HTMLInputElement).value).toBe("15/11/2026");
    expect(screen.queryAllByText("Confira a data informada.")).toHaveLength(0);

    await user.click(
      firstMatch(screen.getAllByRole("combobox", { name: "Tipo da linha 2" })),
    );
    await user.click(await screen.findByRole("option", { name: "Entrada" }));
    expect(
      firstMatch(
        screen.getAllByRole("combobox", { name: "Categoria da linha 2" }),
      ).textContent,
    ).toContain("Selecione");
    await user.click(
      firstMatch(
        screen.getAllByRole("combobox", { name: "Categoria da linha 2" }),
      ),
    );
    await user.click(await screen.findByRole("option", { name: "Salário" }));
    const description = firstMatch(
      screen.getAllByLabelText("Descrição da linha 2"),
    );
    fireEvent.change(description, { target: { value: "" } });
    expect(screen.getAllByText("Informe a descrição.").length).toBeGreaterThan(
      0,
    );
    fireEvent.change(description, { target: { value: "Salário da empresa" } });
    expect(
      firstMatch(
        screen.getAllByRole("combobox", { name: "Categoria da linha 2" }),
      ).textContent,
    ).toContain("Selecione");
    await user.click(
      firstMatch(
        screen.getAllByRole("combobox", { name: "Categoria da linha 2" }),
      ),
    );
    await user.click(await screen.findByRole("option", { name: "Salário" }));

    const amount = firstMatch(screen.getAllByLabelText("Valor da linha 2"));
    fireEvent.change(amount, { target: { value: "" } });
    expect((amount as HTMLInputElement).value).toBe("");
    fireEvent.change(amount, { target: { value: "abc" } });
    expect((amount as HTMLInputElement).value).toBe("");
    expect(screen.getAllByText("Confira o valor informado.").length).toBe(2);
    fireEvent.change(amount, { target: { value: "12,50" } });
    expect((amount as HTMLInputElement).value).toBe("12.5");
    expect(screen.queryAllByText("Confira o valor informado.")).toHaveLength(0);
    expect(
      screen.getAllByText("Esta linha requer revisão manual."),
    ).toHaveLength(2);
  });

  it("reports unreadable previews and clears the selected file when cancelled", async () => {
    const onOpenChange = vi.fn();
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue("offline"));
    const { rerender } = render(
      <FinancialStatementImportDialog
        open
        onOpenChange={onOpenChange}
        categories={categories}
        onReview={vi.fn()}
        onImported={() => {}}
      />,
    );
    fireEvent.change(
      screen.getByLabelText("Selecionar extrato CSV, XLS ou XLSX"),
      {
        target: {
          files: [new File(["statement"], "extrato.csv", { type: "text/csv" })],
        },
      },
    );
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        "Não foi possível ler o extrato.",
      ),
    );
    expect(screen.getByRole("alert").textContent).toContain(
      "Selecione outro arquivo ou tente novamente.",
    );
    expect(screen.getByText("extrato.csv")).toBeTruthy();

    fireEvent.change(
      screen.getByLabelText("Selecionar extrato CSV, XLS ou XLSX"),
      { target: { files: [] } },
    );
    expect(
      screen.getByText(
        "Escolha um arquivo CSV, XLS ou XLSX (até 4 MB e 500 linhas).",
      ),
    ).toBeTruthy();

    await userEvent.setup().keyboard("{Escape}");
    expect(onOpenChange).toHaveBeenCalledWith(false);
    await userEvent
      .setup()
      .click(screen.getByRole("button", { name: "Cancelar" }));
    rerender(
      <FinancialStatementImportDialog
        open={false}
        onOpenChange={onOpenChange}
        categories={categories}
        onReview={vi.fn()}
        onImported={() => {}}
      />,
    );
    expect(screen.queryByText("extrato.csv")).toBeNull();
  });

  it("uses safe errors for malformed preview responses and non-Error confirmation failures", async () => {
    const user = userEvent.setup();
    const badResponse = {
      ok: false,
      json: vi.fn().mockRejectedValue(new Error("invalid json")),
    };
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(badResponse));
    render(
      <FinancialStatementImportDialog
        open
        onOpenChange={() => {}}
        categories={categories}
        onReview={vi.fn()}
        onImported={() => {}}
      />,
    );
    fireEvent.change(
      screen.getByLabelText("Selecionar extrato CSV, XLS ou XLSX"),
      {
        target: {
          files: [new File(["statement"], "erro.csv", { type: "text/csv" })],
        },
      },
    );
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        "Não foi possível ler o extrato.",
      ),
    );

    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(mappedPreview("Mercado", "i".repeat(64))),
    );
    fireEvent.change(
      screen.getByLabelText("Selecionar extrato CSV, XLS ou XLSX"),
      {
        target: {
          files: [new File(["statement"], "valido.csv", { type: "text/csv" })],
        },
      },
    );
    await screen.findAllByLabelText("Descrição da linha 2");
    await user.click(
      firstMatch(
        screen.getAllByRole("combobox", { name: "Categoria da linha 2" }),
      ),
    );
    await user.click(
      await screen.findByRole("option", { name: "Alimentação" }),
    );
    api.request.mockRejectedValueOnce("offline");
    await user.click(
      screen.getByRole("button", { name: "Confirmar importação" }),
    );

    expect((await screen.findByRole("alert")).textContent).toContain(
      "Não foi possível confirmar o resultado da importação.",
    );
  });

  it("uses a safe fallback when confirmation rejects without an Error", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(mappedPreview("Mercado", "z".repeat(64))),
    );
    api.request.mockImplementationOnce(() => Promise.reject(undefined));
    render(
      <FinancialStatementImportDialog
        open
        onOpenChange={() => {}}
        categories={categories}
        onReview={vi.fn()}
        onImported={() => {}}
      />,
    );
    fireEvent.change(
      screen.getByLabelText("Selecionar extrato CSV, XLS ou XLSX"),
      {
        target: {
          files: [new File(["statement"], "extrato.csv", { type: "text/csv" })],
        },
      },
    );
    await screen.findAllByLabelText("Descrição da linha 2");
    await user.click(
      firstMatch(
        screen.getAllByRole("combobox", { name: "Categoria da linha 2" }),
      ),
    );
    await user.click(
      await screen.findByRole("option", { name: "Alimentação" }),
    );
    await user.click(
      screen.getByRole("button", { name: "Confirmar importação" }),
    );

    expect((await screen.findByRole("alert")).textContent).toContain(
      "Não foi possível confirmar o resultado da importação.",
    );
  });

  it("preserves a client-safe Error message from confirmation", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(mappedPreview("Mercado", "y".repeat(64))),
    );
    api.request.mockRejectedValueOnce(
      new Error("Confira o extrato novamente."),
    );
    render(
      <FinancialStatementImportDialog
        open
        onOpenChange={() => {}}
        categories={categories}
        onReview={vi.fn()}
        onImported={() => {}}
      />,
    );
    fireEvent.change(
      screen.getByLabelText("Selecionar extrato CSV, XLS ou XLSX"),
      {
        target: {
          files: [new File(["statement"], "extrato.csv", { type: "text/csv" })],
        },
      },
    );
    await screen.findAllByLabelText("Descrição da linha 2");
    await user.click(
      firstMatch(
        screen.getAllByRole("combobox", { name: "Categoria da linha 2" }),
      ),
    );
    await user.click(
      await screen.findByRole("option", { name: "Alimentação" }),
    );
    await user.click(
      screen.getByRole("button", { name: "Confirmar importação" }),
    );

    expect((await screen.findByRole("alert")).textContent).toContain(
      "Confira o extrato novamente.",
    );
  });

  it("keeps confirmation open and shows the receipt after attempted dismissal", async () => {
    const user = userEvent.setup();
    const pending = deferred<{
      importedCount: number;
      alreadyImportedCount: number;
      duplicateCount: number;
      pendingReviewCount: number;
      entriesByMonth: Record<string, string[]>;
    }>();
    const onImported = vi.fn();
    const onOpenChange = vi.fn();
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(mappedPreview("Mercado", "j".repeat(64))),
    );
    api.request.mockImplementationOnce(() => pending.promise);
    render(
      <FinancialStatementImportDialog
        open
        onOpenChange={onOpenChange}
        categories={categories}
        onReview={vi.fn()}
        onImported={onImported}
      />,
    );
    fireEvent.change(
      screen.getByLabelText("Selecionar extrato CSV, XLS ou XLSX"),
      {
        target: {
          files: [new File(["statement"], "extrato.csv", { type: "text/csv" })],
        },
      },
    );
    await screen.findAllByLabelText("Descrição da linha 2");
    await user.click(
      firstMatch(
        screen.getAllByRole("combobox", { name: "Categoria da linha 2" }),
      ),
    );
    await user.click(
      await screen.findByRole("option", { name: "Alimentação" }),
    );
    const confirmButton = screen.getByRole("button", {
      name: "Confirmar importação",
    });
    act(() => {
      fireEvent.click(confirmButton);
      fireEvent.click(confirmButton);
    });
    expect(api.request).toHaveBeenCalledTimes(1);
    expect((confirmButton as HTMLButtonElement).disabled).toBe(true);
    expect(
      (screen.getByRole("button", { name: "Cancelar" }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
    expect(screen.getByText("Importando… Aguarde a confirmação.")).toBeTruthy();

    await user.keyboard("{Escape}");
    fireEvent.pointerDown(document.body);
    await user.click(screen.getByRole("button", { name: "Close" }));
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog")).toBeTruthy();

    pending.resolve({
      importedCount: 1,
      alreadyImportedCount: 0,
      duplicateCount: 0,
      pendingReviewCount: 0,
      entriesByMonth: {},
    });

    expect(
      await screen.findByRole("heading", { name: "Importação concluída" }),
    ).toBeTruthy();
    expect(onImported).toHaveBeenCalledTimes(1);
    expect(api.request).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole("button", { name: "Fechar" }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("applies a category to exact same-description rows and can opt out of remembering", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          hash: "c".repeat(64),
          headers: ["Data", "Descrição", "Valor"],
          mapping: {
            dateColumn: 0,
            descriptionColumn: 1,
            amountColumn: 2,
            dateFormat: "DMY",
            decimalSeparator: "COMMA",
          },
          rows: [
            {
              sourceRow: 2,
              kind: "EXPENSE",
              description: "Mercado do Bairro",
              actualDate: "2026-11-14",
              amount: 10,
              errors: [],
              categoryId: categories[0].id,
              categorySource: "saved",
            },
            {
              sourceRow: 3,
              kind: "EXPENSE",
              description: " mercado   do bairro ",
              actualDate: "2026-11-14",
              amount: 20,
              errors: [],
            },
            {
              sourceRow: 4,
              kind: "INCOME",
              description: "Mercado do Bairro",
              actualDate: "2026-11-14",
              amount: 30,
              errors: [],
            },
            {
              sourceRow: 5,
              kind: "EXPENSE",
              description: "Padaria da Esquina",
              actualDate: "2026-11-14",
              amount: 12,
              errors: [],
            },
          ],
        }),
        { status: 200 },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);
    api.request.mockResolvedValue({
      importedCount: 3,
      alreadyImportedCount: 0,
      possibleDuplicateCount: 0,
    });
    render(
      <FinancialStatementImportDialog
        open
        onOpenChange={() => {}}
        categories={categories}
        onReview={vi.fn()}
        onImported={() => {}}
      />,
    );
    fireEvent.change(
      screen.getByLabelText("Selecionar extrato CSV, XLS ou XLSX"),
      {
        target: {
          files: [new File(["synthetic"], "extrato.csv", { type: "text/csv" })],
        },
      },
    );
    await userEvent.click(
      await screen.findByRole("button", { name: "Ver todas as linhas" }),
    );
    await screen.findAllByRole("combobox", { name: "Categoria da linha 2" });
    expect(screen.getByRole("dialog").textContent).toContain(
      "1 para importar · 0 associados ou ignorados · 3 para revisar",
    );

    await user.click(
      firstMatch(
        screen.getAllByRole("combobox", { name: "Categoria da linha 3" }),
      ),
    );
    await user.click(
      await screen.findByRole("option", { name: "Alimentação" }),
    );
    expect(
      firstMatch(
        screen.getAllByRole("combobox", { name: "Categoria da linha 2" }),
      ).textContent,
    ).toContain("Alimentação");
    expect(
      firstMatch(
        screen.getAllByRole("combobox", { name: "Categoria da linha 3" }),
      ).textContent,
    ).toContain("Alimentação");
    expect(
      firstMatch(
        screen.getAllByRole("combobox", { name: "Categoria da linha 4" }),
      ).textContent,
    ).toContain("Selecione");

    await user.click(
      firstMatch(
        screen.getAllByRole("combobox", { name: "Categoria da linha 4" }),
      ),
    );
    await user.click(await screen.findByRole("option", { name: "Salário" }));
    expect(
      firstMatch(
        screen.getAllByRole("combobox", { name: "Categoria da linha 5" }),
      ).textContent,
    ).toContain("Selecione");
    await user.click(
      firstMatch(screen.getAllByRole("checkbox", { name: "Importar linha 5" })),
    );
    await user.click(
      screen.getByRole("checkbox", {
        name: /Lembrar minhas categorias para próximos extratos/,
      }),
    );
    await user.click(
      screen.getByRole("button", { name: "Confirmar importação" }),
    );
    await waitFor(() =>
      expect(api.request).toHaveBeenCalledWith(
        "/api/financial-statement-import/confirm",
        expect.objectContaining({
          method: "POST",
          body: expect.stringContaining('"rememberCategories":false'),
        }),
        "Não foi possível confirmar o resultado da importação.",
      ),
    );
    const confirmation = JSON.parse(api.request.mock.calls[0][1].body) as {
      rows: Array<{ sourceRow: number; kind: string; categoryId: string }>;
    };
    expect(confirmation.rows).toEqual([
      expect.objectContaining({
        sourceRow: 2,
        kind: "EXPENSE",
        categoryId: categories[0].id,
      }),
      expect.objectContaining({
        sourceRow: 3,
        kind: "EXPENSE",
        categoryId: categories[0].id,
      }),
      expect.objectContaining({
        sourceRow: 4,
        kind: "INCOME",
        categoryId: categories[1].id,
      }),
    ]);
  });

  it("ignores an older preview after the user switches files", async () => {
    const firstResponse = deferred<Response>();
    const secondResponse = deferred<Response>();
    const fetchMock = vi
      .fn()
      .mockImplementationOnce(() => firstResponse.promise)
      .mockImplementationOnce(() => secondResponse.promise);
    vi.stubGlobal("fetch", fetchMock);
    const { rerender } = render(
      <FinancialStatementImportDialog
        open
        onOpenChange={() => {}}
        categories={categories}
        onReview={vi.fn()}
        onImported={() => {}}
      />,
    );
    const input = screen.getByLabelText("Selecionar extrato CSV, XLS ou XLSX");
    fireEvent.change(input, {
      target: { files: [new File(["a"], "a.csv", { type: "text/csv" })] },
    });
    fireEvent.change(input, {
      target: { files: [new File(["b"], "b.csv", { type: "text/csv" })] },
    });

    secondResponse.resolve(mappedPreview("Arquivo B", "b".repeat(64)));
    await screen.findAllByDisplayValue("Arquivo B");
    firstResponse.resolve(mappedPreview("Arquivo A", "a".repeat(64)));
    await waitFor(() =>
      expect(screen.queryByDisplayValue("Arquivo A")).toBeNull(),
    );
    expect(firstMatch(screen.getAllByDisplayValue("Arquivo B"))).toBeTruthy();
    rerender(
      <FinancialStatementImportDialog
        open
        onOpenChange={() => {}}
        categories={categories}
        onReview={vi.fn()}
        onImported={() => {}}
      />,
    );
  });

  it("ignores a preview that resolves after the dialog closes and reopens", async () => {
    const pendingResponse = deferred<Response>();
    const fetchMock = vi
      .fn()
      .mockImplementationOnce(() => pendingResponse.promise);
    vi.stubGlobal("fetch", fetchMock);
    const props = {
      onOpenChange: () => {},
      categories,
      onImported: () => {},
      onReview: vi.fn(),
    };
    const { rerender } = render(
      <FinancialStatementImportDialog open {...props} />,
    );
    fireEvent.change(
      screen.getByLabelText("Selecionar extrato CSV, XLS ou XLSX"),
      {
        target: { files: [new File(["a"], "a.csv", { type: "text/csv" })] },
      },
    );
    rerender(<FinancialStatementImportDialog open={false} {...props} />);
    rerender(<FinancialStatementImportDialog open {...props} />);
    pendingResponse.resolve(mappedPreview("Prévia antiga", "a".repeat(64)));

    await waitFor(() =>
      expect(screen.queryByDisplayValue("Prévia antiga")).toBeNull(),
    );
    expect(
      screen.queryByRole("textbox", { name: "Descrição da linha 2" }),
    ).toBeNull();
  });

  it("ignores a failed preview after the user switches to another file", async () => {
    const firstRequest = deferred<Response>();
    const fetchMock = vi
      .fn()
      .mockImplementationOnce(() => firstRequest.promise)
      .mockResolvedValueOnce(mappedPreview("Extrato atual", "z".repeat(64)));
    vi.stubGlobal("fetch", fetchMock);
    render(
      <FinancialStatementImportDialog
        open
        onOpenChange={() => {}}
        categories={categories}
        onReview={vi.fn()}
        onImported={() => {}}
      />,
    );
    const input = screen.getByLabelText("Selecionar extrato CSV, XLS ou XLSX");
    fireEvent.change(input, {
      target: { files: [new File(["a"], "a.csv", { type: "text/csv" })] },
    });
    fireEvent.change(input, {
      target: { files: [new File(["b"], "b.csv", { type: "text/csv" })] },
    });

    await screen.findAllByDisplayValue("Extrato atual");
    firstRequest.reject(new Error("A prévia antiga falhou."));
    await waitFor(() =>
      expect(screen.getByRole("status").textContent).toBe(
        "0 para importar · 0 associados ou ignorados · 1 para revisar",
      ),
    );
    expect(toast.error).not.toHaveBeenCalled();
    expect(
      firstMatch(screen.getAllByDisplayValue("Extrato atual")),
    ).toBeTruthy();
  });

  it("links exact unassigned matches in one batch confirmation", async () => {
    const firstId = "11111111-1111-4111-8111-111111111111";
    const secondId = "22222222-2222-4222-8222-222222222222";
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            hash: "b".repeat(64),
            headers: [],
            mapping: {
              dateColumn: 0,
              descriptionColumn: 1,
              amountColumn: 2,
              dateFormat: "DMY",
              decimalSeparator: "COMMA",
            },
            rows: [
              ...[2, 3].map((sourceRow, index) => ({
                sourceRow,
                kind: "EXPENSE",
                description: "Mercado",
                actualDate: "2026-11-14",
                amount: 12.5,
                errors: [],
                possibleDuplicate: true,
                possibleDuplicateAccountAliases: [""],
                otherPossibleDuplicateAccountAliases: [],
                accountDuplicateCandidates: [
                  {
                    entryId: index === 0 ? firstId : secondId,
                    accountAlias: "",
                  },
                ],
              })),
              {
                sourceRow: 4,
                kind: "EXPENSE",
                description: "Padaria",
                actualDate: "2026-11-15",
                amount: 8.5,
                categoryId: categories[0].id,
                errors: [],
                possibleDuplicate: false,
              },
            ],
          }),
          { status: 200 },
        ),
      ),
    );
    api.request.mockResolvedValueOnce({ importedCount: 0, duplicateCount: 2 });
    render(
      <FinancialStatementImportDialog
        open
        onOpenChange={() => {}}
        categories={categories}
        onReview={vi.fn()}
        onImported={() => {}}
      />,
    );
    fireEvent.change(
      screen.getByLabelText("Selecionar extrato CSV, XLS ou XLSX"),
      {
        target: {
          files: [new File(["statement"], "extrato.csv", { type: "text/csv" })],
        },
      },
    );
    await chooseNewAccount("Inter");

    const batchCheckbox = await screen.findByRole("checkbox", {
      name: "Vincular lançamentos antigos a esta conta",
    });
    fireEvent.click(batchCheckbox);
    expect(screen.getByText(/2 repetições serão ignoradas/)).toBeTruthy();
    expect(
      screen.queryByRole("combobox", {
        name: "Revisão da duplicidade da linha 2",
      }),
    ).toBeNull();

    fireEvent.click(
      screen.getByRole("button", { name: "Confirmar importação" }),
    );
    await waitFor(() => expect(api.request).toHaveBeenCalledOnce());
    const confirmation = JSON.parse(api.request.mock.calls[0][1].body) as {
      rows: Array<{ accountDuplicateEntryId: string | null }>;
    };
    expect(confirmation.rows).toMatchObject([
      { accountDuplicateEntryId: firstId },
      { accountDuplicateEntryId: secondId },
      { accountDuplicateEntryId: null },
    ]);
  });

  it("keeps batch linking unavailable when a matching record belongs to another account", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            hash: "c".repeat(64),
            headers: [],
            mapping: {
              dateColumn: 0,
              descriptionColumn: 1,
              amountColumn: 2,
              dateFormat: "DMY",
              decimalSeparator: "COMMA",
            },
            rows: [
              {
                sourceRow: 2,
                kind: "EXPENSE",
                description: "Mercado",
                actualDate: "2026-11-14",
                amount: 12.5,
                errors: [],
                possibleDuplicate: true,
                possibleDuplicateAccountAliases: [""],
                otherPossibleDuplicateAccountAliases: ["PagBank"],
                accountDuplicateCandidates: [
                  {
                    entryId: "11111111-1111-4111-8111-111111111111",
                    accountAlias: "",
                  },
                ],
              },
            ],
          }),
          { status: 200 },
        ),
      ),
    );
    render(
      <FinancialStatementImportDialog
        open
        onOpenChange={() => {}}
        categories={categories}
        onReview={vi.fn()}
        onImported={() => {}}
      />,
    );
    fireEvent.change(
      screen.getByLabelText("Selecionar extrato CSV, XLS ou XLSX"),
      {
        target: {
          files: [new File(["statement"], "extrato.csv", { type: "text/csv" })],
        },
      },
    );
    await chooseNewAccount("Inter");

    expect(
      screen.queryByRole("checkbox", {
        name: "Vincular lançamentos antigos a esta conta",
      }),
    ).toBeNull();
    expect(
      screen.getByRole("button", { name: "Confirmar importação" }),
    ).toHaveProperty("disabled", true);
  });

  it("requires review when an unassigned match is not the first candidate", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            hash: "d".repeat(64),
            headers: [],
            mapping: {
              dateColumn: 0,
              descriptionColumn: 1,
              amountColumn: 2,
              dateFormat: "DMY",
              decimalSeparator: "COMMA",
            },
            rows: [
              {
                sourceRow: 2,
                kind: "EXPENSE",
                description: "Mercado",
                actualDate: "2026-11-14",
                amount: 12.5,
                errors: [],
                possibleDuplicate: true,
                possibleDuplicateAccountAliases: ["PagBank"],
                otherPossibleDuplicateAccountAliases: [""],
                accountDuplicateCandidates: [
                  {
                    entryId: "11111111-1111-4111-8111-111111111111",
                    accountAlias: "PagBank",
                  },
                ],
              },
            ],
          }),
          { status: 200 },
        ),
      ),
    );
    render(
      <FinancialStatementImportDialog
        open
        onOpenChange={() => {}}
        categories={categories}
        onReview={vi.fn()}
        onImported={() => {}}
      />,
    );
    fireEvent.change(
      screen.getByLabelText("Selecionar extrato CSV, XLS ou XLSX"),
      {
        target: {
          files: [new File(["statement"], "extrato.csv", { type: "text/csv" })],
        },
      },
    );
    await chooseNewAccount("Inter");

    expect(
      screen.queryByRole("checkbox", {
        name: "Vincular lançamentos antigos a esta conta",
      }),
    ).toBeNull();
    expect(
      screen.getAllByRole("combobox", {
        name: "Revisão da duplicidade da linha 2",
      }),
    ).toHaveLength(2);
  });
});

describe("limite de upload do extrato", () => {
  it("bloqueia o arquivo grande antes de enviar e permite trocar por outro", async () => {
    const fetcher = vi
      .fn()
      .mockResolvedValue(mappedPreview("Compra de teste", "teste"));
    vi.stubGlobal("fetch", fetcher);
    render(
      <FinancialStatementImportDialog
        open
        onOpenChange={vi.fn()}
        categories={categories}
        onReview={vi.fn()}
        onImported={vi.fn()}
      />,
    );
    const input = screen.getByLabelText("Selecionar extrato CSV, XLS ou XLSX");
    await userEvent.upload(
      input,
      new File([new Uint8Array(4_000_001)], "grande.csv"),
    );
    expect(screen.getByRole("alert").textContent).toMatch(/até 4 MB/);
    expect(fetcher).not.toHaveBeenCalled();

    await userEvent.upload(
      input,
      new File(["Data,Descrição,Valor"], "teste.csv"),
    );
    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("mostra um aviso na tela se a hospedagem responder 413 sem JSON", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response("Too Large", { status: 413 })),
    );
    render(
      <FinancialStatementImportDialog
        open
        onOpenChange={vi.fn()}
        categories={categories}
        onReview={vi.fn()}
        onImported={vi.fn()}
      />,
    );
    await userEvent.upload(
      screen.getByLabelText("Selecionar extrato CSV, XLS ou XLSX"),
      new File(["Data,Descrição,Valor"], "teste.csv"),
    );
    expect((await screen.findByRole("alert")).textContent).toMatch(/até 4 MB/);
  });
});
