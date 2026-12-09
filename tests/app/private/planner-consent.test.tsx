// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { PlannerConsent } from "@/app/(private)/_components/planner-consent";

const fetcher = vi.fn();
const response = (value: unknown, status = 200) =>
  new Response(JSON.stringify(value), { status });
const profile = {
  sharedWith: [{ id: "link", name: "Ana Profissional" }],
  contact: { email: "a@example.test", whatsapp: "5521999999999" },
};
const empty = { sharedWith: [], contact: { email: null, whatsapp: null } };
function mount() {
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <PlannerConsent ownerId="ficticio" />
    </QueryClientProvider>,
  );
}
beforeEach(() => {
  fetcher.mockReset();
  vi.stubGlobal("fetch", fetcher);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
it("shows pending and load failure", async () => {
  fetcher.mockResolvedValue(response({}, 503));
  mount();
  expect(screen.getByText("Carregando acesso autorizado…")).toBeTruthy();
  expect((await screen.findByRole("alert")).textContent).toContain(
    "Não foi possível continuar",
  );
});
it("accepts only after checking the requested identity; saves opt-in contacts and revokes", async () => {
  const user = userEvent.setup();
  fetcher.mockImplementation(async (_path, opts) => {
    if (opts.method === "DELETE") return response({ ok: true });
    if (opts.method === "POST") {
      const input = JSON.parse(opts.body);
      if (input.action === "preview")
        return response({
          plannerName: "Ana",
          plannerEmail: "ana@example.test",
        });
      return response({ ok: true });
    }
    return response(profile);
  });
  mount();
  await screen.findByText("Ana Profissional");
  await user.type(screen.getByLabelText("Código recebido"), "a".repeat(32));
  await user.click(screen.getByRole("button", { name: "Conferir convite" }));
  expect(await screen.findByText("Solicitado por Ana")).toBeTruthy();
  await user.click(screen.getByRole("checkbox"));
  await user.click(screen.getByRole("button", { name: "Aceitar e autorizar" }));
  await screen.findByText("Acesso autorizado.");
  await user.click(screen.getByRole("button", { name: "Salvar contatos" }));
  await screen.findByText("Contatos atualizados.");
  await user.click(screen.getByRole("button", { name: "Revogar acesso" }));
  await screen.findByText("Acesso revogado.");
  expect(fetcher).toHaveBeenCalledWith(
    "/api/planner-consent",
    expect.objectContaining({
      method: "DELETE",
      body: JSON.stringify({ id: "link" }),
    }),
  );
});
it("has a clear empty state and does not add contact details or swallow a failure", async () => {
  const user = userEvent.setup();
  fetcher.mockImplementation(async () => response(empty));
  mount();
  await screen.findByText("Nenhum planejador tem acesso agora.");
  await user.click(screen.getByRole("button", { name: "Salvar contatos" }));
  await screen.findByText("Contatos atualizados.");
  expect(fetcher).toHaveBeenCalledWith(
    "/api/planner-consent",
    expect.objectContaining({
      body: JSON.stringify({ action: "contact", email: null, whatsapp: null }),
    }),
  );
  fetcher.mockResolvedValueOnce(response({ message: "Conta bloqueada." }, 403));
  await user.click(screen.getByRole("button", { name: "Salvar contatos" }));
  await screen.findByText("Conta bloqueada.");
  fetcher.mockRejectedValueOnce("simulated");
  await user.click(screen.getByRole("button", { name: "Salvar contatos" }));
  await waitFor(() =>
    expect(screen.getByRole("alert").textContent).toContain(
      "Não foi possível continuar",
    ),
  );
});
