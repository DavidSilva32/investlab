// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import { FinancialSourceScopePanel } from "@/app/(private)/financas/_components/financial-source-scope";
import { QueryClientWrapper } from "../../../utils/query-client-wrapper";
import * as api from "@/lib/api-client";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
const empty = {
  month: "2026-11",
  sources: [],
  revision: "revision-one",
  declaration: { state: "absent" },
};
const open = async () => {
  const user = userEvent.setup();
  render(<FinancialSourceScopePanel month="2026-11" owner="own" />, {
    wrapper: QueryClientWrapper,
  });
  await user.click(
    screen.getByRole("button", { name: "Ver contas e cartões do mês" }),
  );
  return user;
};
const save = () =>
  screen.getByRole("button", { name: "Salvar declaração do mês" });
const choice = () =>
  screen.getByRole("combobox", { name: "Outras fontes neste mês" });

it("does not show a mismatched month and can retry safely to an empty owner scope", async () => {
  const request = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ ...empty, month: "2026-10" }))
    .mockResolvedValueOnce(Response.json(empty));
  vi.stubGlobal("fetch", request);
  const user = await open();
  await screen.findByText(/Fontes indisponíveis/);
  expect(screen.queryByRole("combobox")).toBeNull();
  await user.click(screen.getByRole("button", { name: "Tentar novamente" }));
  await screen.findByText(/Nenhuma conta ou cartão identificado/);
  expect(request).toHaveBeenLastCalledWith(
    "/api/finance-review/source-scope?month=2026-11",
    expect.objectContaining({ headers: { "x-finance-expected-owner": "own" } }),
  );
});

it("clears an old selection on a changed source revision and requires a new declaration", async () => {
  const request = vi
    .fn()
    .mockResolvedValueOnce(Response.json(empty))
    .mockResolvedValueOnce(
      Response.json({ message: "O escopo mudou" }, { status: 409 }),
    )
    .mockResolvedValueOnce(
      Response.json({
        ...empty,
        revision: "revision-two",
        declaration: { state: "stale" },
        sources: [
          { kind: "ACCOUNT", label: null, status: "unidentified" },
          {
            kind: "CARD",
            label: "Cartão fictício",
            status: "card-proof-unavailable",
          },
        ],
      }),
    )
    .mockResolvedValueOnce(
      Response.json({
        ...empty,
        revision: "revision-two",
        declaration: { state: "saved", outsideSources: "reported" },
      }),
    );
  vi.stubGlobal("fetch", request);
  const user = await open();
  await screen.findByRole("combobox");
  await user.selectOptions(choice(), "none-known");
  await user.selectOptions(choice(), "");
  expect(save()).toHaveProperty("disabled", true);
  await user.selectOptions(choice(), "none-known");
  await user.click(save());
  await screen.findByText(/A lista mudou/);
  expect(screen.getByText(/sem identificação/)).toBeTruthy();
  expect(screen.getByText("Cartão: Cartão fictício")).toBeTruthy();
  expect(choice()).toHaveProperty("value", "");
  expect(screen.getByRole("alert").textContent).toBe("O escopo mudou");
  await user.selectOptions(choice(), "reported");
  await user.click(save());
  await screen.findByText(/Declaração registrada/);
  expect(JSON.parse(String(request.mock.calls[3][1].body))).toEqual({
    month: empty.month,
    revision: "revision-two",
    outsideSources: "reported",
  });
});

it("does not refetch for a failed save unrelated to a stale revision", async () => {
  const request = vi
    .fn()
    .mockResolvedValueOnce(Response.json(empty))
    .mockResolvedValueOnce(
      Response.json({ message: "Indisponível" }, { status: 503 }),
    );
  vi.stubGlobal("fetch", request);
  const user = await open();
  await screen.findByRole("combobox");
  await user.selectOptions(choice(), "none-known");
  await user.click(save());
  expect(await screen.findByRole("alert")).toHaveProperty(
    "textContent",
    "Indisponível",
  );
  expect(request).toHaveBeenCalledTimes(2);
  expect(choice()).toHaveProperty("value", "none-known");
});

it("does not treat an unexpected mutation failure as a stale server revision", async () => {
  const request = vi
    .spyOn(api, "apiRequest")
    .mockResolvedValueOnce(empty)
    .mockRejectedValueOnce(new Error("Falha inesperada"));
  try {
    const user = await open();
    await screen.findByRole("combobox");
    await user.selectOptions(choice(), "none-known");
    await user.click(save());
    expect(await screen.findByRole("alert")).toHaveProperty(
      "textContent",
      "Falha inesperada",
    );
    expect(request).toHaveBeenCalledTimes(2);
  } finally {
    request.mockRestore();
  }
});

it("shows a single readable status per source and disables changes while saving", async () => {
  let finish!: (response: Response) => void;
  const sources = [
    { kind: "ACCOUNT", label: "Conta conferida", status: "review-recorded" },
    {
      kind: "ACCOUNT",
      label: "Conta com extrato",
      status: "statement-needs-review",
    },
    {
      kind: "CARD",
      label: "Cartão fictício",
      status: "card-proof-unavailable",
    },
  ];
  const request = vi.fn(async (_url: string, init?: RequestInit) =>
    init?.method === "POST"
      ? new Promise<Response>((resolve) => {
          finish = resolve;
        })
      : Response.json({ ...empty, sources }),
  );
  vi.stubGlobal("fetch", request);
  const user = await open();
  await screen.findByText("Conta: Conta conferida");
  expect(screen.getAllByRole("listitem")).toHaveLength(3);
  for (const status of [
    "Conferência registrada neste mês",
    "Extrato informado; falta conferir",
    "Sem conferência de cartão",
  ]) {
    const chip = screen.getByText(status);
    expect(
      chip.parentElement?.querySelectorAll('svg[aria-hidden="true"]'),
    ).toHaveLength(1);
  }
  await user.selectOptions(choice(), "none-known");
  await user.click(save());
  expect(
    await screen.findByRole("button", { name: "Salvando…" }),
  ).toHaveProperty("disabled", true);
  expect(choice()).toHaveProperty("disabled", true);
  finish(
    Response.json({
      ...empty,
      sources,
      declaration: { state: "saved", outsideSources: "none-known" },
    }),
  );
  await screen.findByText("Declaração registrada.");
  expect(request).toHaveBeenCalledTimes(2);
});
