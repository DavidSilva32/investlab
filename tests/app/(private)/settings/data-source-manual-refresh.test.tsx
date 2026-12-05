// @vitest-environment jsdom
import { toast } from "sonner";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { CvmManualRefresh } from "@/app/(private)/settings/_components/cvm-manual-refresh";
import { BrapiManualRefresh } from "@/app/(private)/settings/_components/brapi-manual-refresh";

import { DataSourceBatch } from "@/app/(private)/settings/_components/data-source-batch";

vi.mock("sonner", () => ({
  toast: {
    error: vi.fn(),
    info: vi.fn(),
    loading: vi.fn(),
    success: vi.fn(),
    warning: vi.fn(),
  },
}));

const lastSucceededAt = "2026-12-04T07:00:00Z";
const retryAfter = "2026-12-05T10:30:00Z";
const clients: QueryClient[] = [];
afterEach(() => {
  cleanup();
  clients.splice(0).forEach((client) => client.clear());
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});
function mount(component: ReactNode) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  clients.push(client);
  render(
    <QueryClientProvider client={client}>{component}</QueryClientProvider>,
  );
}
function network(
  handler: (url: string, method: string) => Response | Promise<Response>,
) {
  const fetcher = vi.fn(async (url: string, options?: RequestInit) =>
    handler(url, options?.method ?? "GET"),
  );
  vi.stubGlobal("fetch", fetcher);
  return fetcher;
}

it("starts CVM only after opening and validating a ticker", async () => {
  const fetcher = network((_url, method) =>
    method === "POST"
      ? Response.json({ state: { status: "running" } }, { status: 202 })
      : Response.json({ source: { status: "COMPLETED", lastSucceededAt } }),
  );
  const user = userEvent.setup();
  mount(<CvmManualRefresh />);
  expect(screen.queryByRole("textbox")).toBeNull();
  expect(fetcher).not.toHaveBeenCalled();
  await user.click(
    screen.getByRole("button", { name: "Atualizar balanços de uma empresa" }),
  );
  await screen.findByText(/Último balanço atualizado/);
  const input = screen.getByRole("textbox", { name: "Código da ação" });
  const button = screen.getByRole<HTMLButtonElement>("button", {
    name: "Atualizar balanços",
  });
  expect(button.disabled).toBe(true);
  fireEvent.submit(button.form!);
  await user.type(input, "bbse3");
  await user.click(button);
  await screen.findByText(/Solicitação aceita/);
  expect(
    fetcher.mock.calls.filter(([, init]) => init?.method === "POST"),
  ).toEqual([
    [
      "/api/admin/data-sources/cvm",
      expect.objectContaining({ body: '{"ticker":"BBSE3"}' }),
    ],
  ]);
});

it("shows a running CVM update without sending another request", async () => {
  const fetcher = network(() =>
    Response.json({ source: { status: "RUNNING", lastSucceededAt } }),
  );
  const user = userEvent.setup();
  mount(<CvmManualRefresh />);
  await user.click(
    screen.getByRole("button", { name: "Atualizar balanços de uma empresa" }),
  );
  await screen.findByText("Atualização da CVM em andamento.");
  await user.type(screen.getByRole("textbox"), "BBSE3");
  const button = screen.getByRole<HTMLButtonElement>("button", {
    name: "Atualizar balanços",
  });
  expect(button.disabled).toBe(true);
  fireEvent.submit(button.form!);
  expect(fetcher.mock.calls.some(([, init]) => init?.method === "POST")).toBe(
    false,
  );
});

it("shows CVM provider retry guidance after refusal and keeps the last success", async () => {
  network((_url, method) =>
    method === "POST"
      ? Response.json(
          { message: "A CVM limitou novas consultas." },
          { status: 429 },
        )
      : Response.json({
          source: { status: "FAILED", retryAfter, lastSucceededAt },
        }),
  );
  const user = userEvent.setup();
  mount(<CvmManualRefresh />);
  await user.click(
    screen.getByRole("button", { name: "Atualizar balanços de uma empresa" }),
  );
  await screen.findByText(/após/);
  await user.type(screen.getByRole("textbox"), "BBSE3");
  await user.click(screen.getByRole("button", { name: "Atualizar balanços" }));
  await screen.findByRole("alert", { name: "" });
  expect(screen.getByRole("alert").textContent).toContain("limitou");
  expect(screen.getByText(/Último balanço atualizado/)).toBeTruthy();
});

it.each([
  [0, 0, "Nenhuma cotação precisava de atualização."],
  [1, 0, "Não chegaram novas cotações."],
  [2, 1, "Cotações atualizadas para 1"],
] as const)(
  "opens an independent BRAPI batch and reports result",
  async (attemptedIssuers, updatedIssuers, text) => {
    const fetcher = network((_url, method) =>
      method === "POST"
        ? Response.json({ attemptedIssuers, updatedIssuers })
        : Response.json({ source: null }),
    );
    const user = userEvent.setup();
    mount(<BrapiManualRefresh />);
    await user.click(
      screen.getByRole("button", { name: "Atualizar cotações" }),
    );
    await waitFor(() =>
      expect(screen.getByRole("status").textContent).toContain(text),
    );
    const calls = fetcher.mock.calls.filter(
      ([, init]) => init?.method === "POST",
    );
    expect(calls).toHaveLength(1);
    expect(calls[0]?.[0]).toBe("/api/admin/data-sources/brapi");
  },
);

it("shows running BRAPI work without starting a duplicate", async () => {
  const fetcher = network(() =>
    Response.json({ source: { status: "RUNNING", retryAfter: null } }),
  );
  mount(<BrapiManualRefresh />);
  await screen.findByText("Atualização de cotações em andamento.");
  const button = screen.getByRole<HTMLButtonElement>("button", {
    name: "Atualizar cotações",
  });
  expect(button.disabled).toBe(true);
  expect(fetcher.mock.calls.some(([, init]) => init?.method === "POST")).toBe(
    false,
  );
});

it("retains the BRAPI restriction notice without declaring an update", async () => {
  network((_url, method) =>
    method === "POST"
      ? Response.json(
          { message: "A BRAPI limitou novas consultas." },
          { status: 429 },
        )
      : Response.json({ source: { status: "FAILED", retryAfter } }),
  );
  const user = userEvent.setup();
  mount(<BrapiManualRefresh />);
  await screen.findByText(/após/);
  await user.click(screen.getByRole("button", { name: "Atualizar cotações" }));
  expect((await screen.findByRole("alert")).textContent).toContain("limitou");
  expect(screen.getByRole("status").textContent).toBe("");
});

it("shows a failed status lookup without implying CVM data changed", async () => {
  network(() =>
    Response.json({ message: "Fonte indisponível." }, { status: 503 }),
  );
  const user = userEvent.setup();
  mount(<CvmManualRefresh />);
  await user.click(
    screen.getByRole("button", { name: "Atualizar balanços de uma empresa" }),
  );
  expect((await screen.findByRole("alert")).textContent).toBe(
    "Fonte indisponível.",
  );
  expect(screen.getByRole("status").textContent).toBe("");
});

it("does not report completion if a queued CVM job subsequently fails", async () => {
  let queued = false;
  network((_url, method) => {
    if (method === "POST") {
      queued = true;
      return Response.json({ state: { status: "running" } }, { status: 202 });
    }
    return Response.json({
      source: queued ? { status: "FAILED", lastSucceededAt } : null,
    });
  });
  const user = userEvent.setup();
  mount(<CvmManualRefresh />);
  await user.click(
    screen.getByRole("button", { name: "Atualizar balanços de uma empresa" }),
  );
  await user.type(screen.getByRole("textbox"), "BBSE3");
  await user.click(screen.getByRole("button", { name: "Atualizar balanços" }));
  await screen.findByText(/A tentativa não trouxe novos balanços/);
  expect(screen.getByText(/Último balanço atualizado/)).toBeTruthy();
});

it("starts both sources without a ticker and separates partial success from a limit", async () => {
  let finish!: (response: Response) => void;
  const fetcher = network(
    () =>
      new Promise<Response>((resolve) => {
        finish = resolve;
      }),
  );
  mount(<DataSourceBatch />);
  const user = userEvent.setup();
  const button = screen.getByRole<HTMLButtonElement>("button", {
    name: "Atualizar balanços e cotações",
  });
  expect(fetcher).not.toHaveBeenCalled();
  await user.click(button);
  expect(button.disabled).toBe(true);
  expect(screen.getByRole("status").textContent).toContain("Verificando");
  finish(
    Response.json({
      cvm: { status: "checked", updated: 1, attempted: 1, hasPending: true },
      brapi: { status: "limited" },
    }),
  );
  expect(await screen.findByText(/Empresas atualizadas: 1/)).toBeTruthy();
  expect(toast.loading).toHaveBeenCalledExactlyOnceWith(
    "Verificando balanços e cotações…",
    { id: "data-source-batch" },
  );
  expect(toast.warning).toHaveBeenCalledExactlyOnceWith(
    "Verificação parcial das fontes.",
    expect.objectContaining({ id: "data-source-batch" }),
  );
  expect(toast.success).not.toHaveBeenCalled();
  expect(screen.getByText(/Ainda há dados pendentes/)).toBeTruthy();
  expect(screen.getByText(/A fonte limitou novas consultas/)).toBeTruthy();
  expect(fetcher).toHaveBeenCalledExactlyOnceWith(
    "/api/admin/data-sources/batch",
    expect.objectContaining({ method: "POST" }),
  );
});
it.each([
  {
    cvm: { status: "busy" },
    brapi: { status: "unavailable" },
    first: /em andamento/,
    second: /Não foi possível atualizar/,
  },
  {
    cvm: { status: "checked", updated: 0, attempted: 0, hasPending: false },
    brapi: { status: "checked", updated: 0, attempted: 3, hasPending: false },
    first: /Nenhuma empresa/,
    second: /Não chegaram dados novos/,
  },
])(
  "explains the response from each source",
  async ({ cvm, brapi, first, second }) => {
    network(() => Response.json({ cvm, brapi }));
    mount(<DataSourceBatch />);
    await userEvent
      .setup()
      .click(
        screen.getByRole("button", { name: "Atualizar balanços e cotações" }),
      );
    expect(await screen.findByText(first)).toBeTruthy();
    expect(screen.getByText(second)).toBeTruthy();
  },
);
it("reports request failure without pretending either source ran", async () => {
  network(() =>
    Response.json(
      { message: "Não foi possível iniciar a atualização." },
      { status: 503 },
    ),
  );
  mount(<DataSourceBatch />);
  await userEvent
    .setup()
    .click(
      screen.getByRole("button", { name: "Atualizar balanços e cotações" }),
    );
  expect((await screen.findByRole("alert")).textContent).toContain(
    "Não foi possível iniciar",
  );
  expect(toast.error).toHaveBeenCalledExactlyOnceWith(
    "Não foi possível iniciar a atualização.",
    expect.objectContaining({ id: "data-source-batch" }),
  );
});

it.each([
  [
    "checked",
    "checked",
    false,
    "success",
    "Verificação concluída nas duas fontes.",
  ],
  ["checked", "checked", true, "info", "Ainda há dados pendentes."],
  ["limited", "busy", false, "warning", "Há limite de consultas nas fontes."],
  ["busy", "busy", false, "info", "Já existe uma atualização em andamento."],
  [
    "unavailable",
    "unavailable",
    false,
    "error",
    "Não foi possível verificar as duas fontes.",
  ],
] as const)(
  "updates the existing notification for %s/%s (pending: %s)",
  async (cvm, brapi, hasPending, type, message) => {
    const fetcher = network(() =>
      Response.json({
        cvm: { status: cvm, attempted: 1, updated: 1, hasPending },
        brapi: { status: brapi, attempted: 0, updated: 0, hasPending: false },
      }),
    );
    mount(<DataSourceBatch />);
    const button = screen.getByRole("button", {
      name: "Atualizar balanços e cotações",
    });
    // React has not yet committed disabled for this second click.
    act(() => {
      button.click();
      button.click();
    });
    await waitFor(() =>
      expect(toast[type]).toHaveBeenCalledExactlyOnceWith(
        message,
        expect.objectContaining({ id: "data-source-batch" }),
      ),
    );
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(toast.loading).toHaveBeenCalledTimes(1);
    if (type !== "success") expect(toast.success).not.toHaveBeenCalled();
  },
);
