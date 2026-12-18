// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
vi.mock("@/components/app-shell", () => ({
  useShellAuthenticatedUserId: () => "fixture",
  AppShell: ({
    title,
    children,
  }: {
    title: string;
    children: React.ReactNode;
  }) => <main aria-label={title}>{children}</main>,
}));
import PlannerPage, { metadata } from "@/app/(private)/mesa-do-planejador/page";
import { PlannerDesk } from "@/app/(private)/mesa-do-planejador/planner-desk";
import { PlannerDemo } from "@/app/(public)/demonstracao/_components/planner-demo";

const id = "d5536890-b77d-4c7f-841a-1c013b85b347";
const second = "4da0f69d-c864-44ac-85d8-c2008de6af70";
const code = "a".repeat(32);
const fetcher = vi.fn();
const base = {
  own: [],
  sharedWith: [],
  contact: { email: null, whatsapp: null },
};
const point = {
  referenceDate: "2026-11-30",
  savedAt: "2026-12-01T12:00:00Z",
  knownValueCents: "4455000",
  complete: true,
};
const record = {
  name: "Cliente de Exemplo",
  email: "cliente@example.test",
  whatsapp: "5521999999999",
  current: {
    ...point,
    allocation: [
      { label: "Renda fixa", valueCents: "20000" },
      { label: "Renda variável", valueCents: "25000" },
    ],
  },
  previous: {
    ...point,
    referenceDate: "2026-10-31",
    knownValueCents: "4200000",
    allocation: [
      { label: "Renda fixa", valueCents: "10000" },
      { label: "Fundos", valueCents: "8000" },
    ],
  },
  contributionMonth: "2026-11",
  positionCount: 4,
  sourceReferences: [{ source: "B3", referenceDate: "2026-11-30" }],
  goals: [
    {
      name: "Viagem",
      targetAmount: "1000",
      monthlyPlannedAmount: "100",
      progressCents: "20000",
      progressChangeCents: "5000",
      observedOn: "2026-11-30",
    },
    {
      name: "Meta sem valores",
      targetAmount: null,
      monthlyPlannedAmount: null,
      progressCents: null,
      observedOn: null,
    },
    {
      name: "Meta sem data",
      targetAmount: null,
      monthlyPlannedAmount: null,
      progressCents: "0",
      observedOn: null,
    },
  ],
  meetingDate: "2026-12-18",
  draft: "Revisão fictícia.",
};
const one = { id, email: "cliente@example.test", acceptedAt: "2026-11-01" };
const waiting = { id: second, email: "convite@example.test", acceptedAt: null };
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
type DeskShape = {
  own: unknown[];
  sharedWith: unknown[];
  contact: Record<string, unknown>;
};
function mockApi(desk: DeskShape = base, detail: unknown = record) {
  fetcher.mockImplementation(async (path, options) => {
    if (options?.method === "POST" || options?.method === "DELETE") {
      const action = JSON.parse(options.body).action;
      if (action === "invite") return json({ code });
      return json({ ok: true });
    }
    return json(String(path).includes("?id=") ? detail : desk);
  });
}
function renderDesk() {
  return render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <PlannerDesk />
    </QueryClientProvider>,
  );
}
const button = (name: string) => screen.getByRole("button", { name });
beforeEach(() => {
  fetcher.mockReset();
  vi.stubGlobal("fetch", fetcher);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
describe("Área do Planejador", () => {
  it("starts the authorized review with changes and concrete things to check", async () => {
    mockApi(
      { ...base, own: [one] },
      {
        ...record,
        current: null,
        previous: null,
        contributionMonth: "2026-11",
      },
    );
    renderDesk();
    await userEvent.click(
      await screen.findByRole("button", { name: "Abrir ficha" }),
    );
    const changes = await screen.findByRole("region", { name: "O que mudou" });
    expect(within(changes).getAllByText("Indisponível")).toHaveLength(2);
    const checks = screen.getByRole("region", { name: "O que falta conferir" });
    expect(
      within(checks)
        .getAllByRole("listitem")
        .map(({ textContent }) => textContent),
    ).toEqual([
      "Posição ainda não disponível.",
      "Sem uma revisão anterior para comparar.",
      "O aporte do mês ainda não foi informado.",
    ]);
    expect(within(changes).queryByText(/R[$] 0,00/)).toBeNull();
    expect(
      fetcher.mock.calls.some(([, options]) => options?.method === "POST"),
    ).toBe(false);
  });

  it("marks a known partial balance and missing source separately", async () => {
    mockApi(
      { ...base, own: [one] },
      {
        ...record,
        current: { ...record.current, complete: false },
        sourceReferences: [],
      },
    );
    renderDesk();
    await userEvent.click(
      await screen.findByRole("button", { name: "Abrir ficha" }),
    );
    const changes = await screen.findByRole("region", { name: "O que mudou" });
    expect(within(changes).getByText("Saldo parcial")).toBeTruthy();
    expect(within(changes).getByText(/44.550,00/)).toBeTruthy();
    const checks = screen.getByRole("region", { name: "O que falta conferir" });
    expect(
      within(checks).getByText("A fonte da posição atual não foi informada."),
    ).toBeTruthy();
    expect(
      within(checks).getByText(
        "Não há dados comparáveis entre as duas revisões.",
      ),
    ).toBeTruthy();
  });
  it("leads with an authorized client meeting and opens the right ficha", async () => {
    const formatDate = new Intl.DateTimeFormat("sv-SE", {
      timeZone: "America/Sao_Paulo",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    });
    const meetingDate = formatDate.format(new Date());
    const upcoming = formatDate.format(new Date(Date.now() + 86_400_000));
    mockApi({
      ...base,
      own: [
        { ...one, id: "other", email: "sem-data@example.test" },
        { ...waiting, meetingDate },
        {
          ...one,
          id: "upcoming",
          email: "amanha@example.test",
          meetingDate: upcoming,
        },
        { ...one, meetingDate },
      ],
    });
    Element.prototype.scrollIntoView = vi.fn();
    renderDesk();
    const priority = await screen.findByText("Reunião hoje");
    const row = within(priority.parentElement as HTMLElement);
    expect(screen.getByText(/Reunião próxima ·/)).toBeTruthy();
    expect(row.getByText(one.email)).toBeTruthy();
    const openButtons = screen.getAllByRole("button", { name: "Abrir ficha" });
    expect(openButtons[0]).toBe(
      row.getByRole("button", { name: "Abrir ficha" }),
    );
    await userEvent.click(openButtons[0]);
    await screen.findByRole("heading", { name: "Cliente de Exemplo" });
    expect(fetcher).toHaveBeenCalledWith(
      "/api/planner?id=" + id,
      expect.anything(),
    );
  });

  it("shows the declared monthly amount and provenance without an edit action", async () => {
    mockApi(
      { ...base, own: [one] },
      {
        ...record,
        contribution: {
          month: "2026-11",
          amountCents: "0",
          source: "client_reported",
          confirmedAt: "2026-11-02T00:00:00Z",
        },
      },
    );
    Element.prototype.scrollIntoView = vi.fn();
    renderDesk();
    await userEvent.click(
      await screen.findByRole("button", { name: "Abrir ficha" }),
    );
    expect(await screen.findByText("Aporte de novembro de 2026")).toBeTruthy();
    const agenda = screen.getByRole("navigation", { name: "Pauta da reunião" });
    const links = within(agenda).getAllByRole("link");
    expect(links.map((link) => link.textContent)).toEqual([
      "Última revisão",
      "Aporte do mês",
      "Próximo passo",
    ]);
    const originalHash = window.location.hash;
    for (const link of links) {
      await userEvent.click(link);
      const target = document.getElementById(
        link.getAttribute("href")!.slice(1),
      );
      expect(target).not.toBeNull();
      expect(document.activeElement).toBe(target);
    }
    expect(window.location.hash).toBe(originalHash);
    const absent = document.getElementById("planner-agenda-review")!;
    const idBefore = absent.id;
    absent.removeAttribute("id");
    try {
      const event = new MouseEvent("click", {
        bubbles: true,
        cancelable: true,
      });
      expect(links[0].dispatchEvent(event)).toBe(true);
    } finally {
      absent.id = idBefore;
    }
    expect(screen.getByText(/R\$ 0,00 · informado pelo cliente/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Editar aporte/ })).toBeNull();
  });
  it.each([
    [
      {
        previous: { amountCents: "0" },
        wasCaptured: true,
        changeCents: "1000000",
      },
      /R\$ 0,00 · Diferença: R\$ 10.000,00/,
    ],
    [
      { previous: null, wasCaptured: true, changeCents: null },
      /Não informado na época/,
    ],
    [
      { previous: null, wasCaptured: false, changeCents: null },
      /Sem registro na revisão salva/,
    ],
  ])(
    "labels confirmed comparison and historical gaps",
    async (comparison, label) => {
      mockApi(
        { ...base, own: [one] },
        {
          ...record,
          contributionComparison: { ...comparison, month: "2026-10" },
        },
      );
      Element.prototype.scrollIntoView = vi.fn();
      renderDesk();
      await userEvent.click(
        await screen.findByRole("button", { name: "Abrir ficha" }),
      );
      expect(
        await screen.findByText("Na revisão: outubro de 2026"),
      ).toBeTruthy();
      expect(screen.getByText(label)).toBeTruthy();
    },
  );
  it("shows goal balance changes separately from planned contributions", async () => {
    mockApi({ ...base, own: [one] });
    Element.prototype.scrollIntoView = vi.fn();
    renderDesk();
    await userEvent.click(
      await screen.findByRole("button", { name: "Abrir ficha" }),
    );
    expect(
      await screen.findByText(/Variação do saldo desde a revisão: R\$ 50,00/),
    ).toBeTruthy();
    expect(
      screen.getByText(/Aportes planejados não são aportes confirmados/),
    ).toBeTruthy();
  });
  it("shows one useful empty state and creates and copies an invitation", async () => {
    mockApi();
    const user = userEvent.setup();
    const clipboard = vi
      .spyOn(navigator.clipboard, "writeText")
      .mockResolvedValue();
    renderDesk();
    await screen.findByText("Convide seu primeiro cliente");
    expect(
      screen
        .getByRole("link", { name: "Ver ficha de exemplo" })
        .getAttribute("href"),
    ).toBe("/demonstracao#mesa-do-planejador");
    expect(
      screen.queryByText(
        "A ficha aparece aqui depois que o cliente autorizar a consulta.",
      ),
    ).toBeNull();
    await user.type(
      screen.getByLabelText("E-mail do cliente"),
      "cliente@example.test",
    );
    await user.click(button("Criar convite"));
    expect(
      ((await screen.findByLabelText(/Código do convite/)) as HTMLInputElement)
        .value,
    ).toBe(code);
    await user.click(button("Copiar código"));
    expect(clipboard).toHaveBeenCalledWith(code);
    await screen.findByText("Código copiado.");
    await user.click(button("Copiar mensagem"));
    const message = clipboard.mock.lastCall?.[0];
    expect(message).toContain("Conferir convite");
    expect(message).toContain("Aceitar e autorizar");
    expect(message).toContain(`Código: ${code}`);
    expect(message).toContain("7 dias");
    const link = message?.split("\n").find((line) => line.startsWith("http"));
    expect(link).toBe(
      `${window.location.origin}/privacidade-conta#compartilhamento-com-planejador`,
    );
    expect(link).not.toContain(code);
    await screen.findByText("Mensagem do convite copiada.");
    expect(screen.queryByLabelText("Mensagem do convite")).toBeNull();

    clipboard.mockRejectedValueOnce(new Error("clipboard blocked"));
    await user.click(button("Copiar mensagem"));
    expect(
      (
        (await screen.findByLabelText(
          "Mensagem do convite",
        )) as HTMLTextAreaElement
      ).value,
    ).toBe(message);
    await user.click(button("Copiar mensagem"));
    expect(screen.queryByLabelText("Mensagem do convite")).toBeNull();
  });
  it("renders complete evidence and contacts; enables editing and removing access", async () => {
    mockApi({
      own: [one, waiting],
      sharedWith: [{ id: "sharing", name: "Outro planejador" }],
      contact: { email: "my@example.test", whatsapp: "5521980000000" },
    });
    const user = userEvent.setup();
    const clipboard = vi
      .spyOn(navigator.clipboard, "writeText")
      .mockRejectedValueOnce(new Error("permission"));
    Element.prototype.scrollIntoView = vi.fn();
    renderDesk();
    await screen.findByText("Aguardando aceite");
    expect(screen.getByText("cliente ativo", { exact: false })).toBeTruthy();
    expect(screen.getByText("convite pendente", { exact: false })).toBeTruthy();
    await user.click(button("Abrir ficha"));
    await screen.findByRole("heading", { name: "Cliente de Exemplo" });
    expect(screen.getByText("R$ 2.550,00")).toBeTruthy();
    expect(screen.getByText(/Saldo observado: R\$ 200,00/)).toBeTruthy();
    expect(screen.getByText("Não informado")).toBeTruthy();
    expect(screen.getByText(/Na revisão anterior: R\$ 100,00/)).toBeTruthy();
    expect(screen.getByText("Não observado neste período")).toBeTruthy();
    expect(screen.getByText(/B3 \(30\/11\/2026\)/)).toBeTruthy();
    expect(
      screen.getByRole("link", { name: "WhatsApp" }).getAttribute("href"),
    ).toBe("https://wa.me/5521999999999");
    expect(
      screen.getByRole("link", { name: "E-mail" }).getAttribute("href"),
    ).toBe("mailto:cliente%40example.test");
    await user.click(button("Gerar resumo"));
    const draft = screen.getByLabelText("Resumo para revisar");
    await user.clear(draft);
    expect(button("Copiar resumo")).toHaveProperty("disabled", true);
    await user.type(draft, "Texto revisado");
    expect(button("Gerar resumo")).toHaveProperty("disabled", true);
    await user.click(button("Gerar resumo"));
    await user.click(button("Copiar resumo"));
    expect(clipboard).toHaveBeenCalledWith("Texto revisado");
    await screen.findByText(/Não foi possível copiar/);
    await user.click(button("Registrar revisão"));
    await screen.findByText("Revisão registrada.");
    await user.click(button("Salvar data"));
    await screen.findByText("Data atualizada.");
    fireEvent.change(screen.getByRole("textbox", { name: "Próxima reunião" }), {
      target: { value: "" },
    });
    await user.click(button("Salvar data"));
    await screen.findByText("Data atualizada.");
    await user.click(button("Voltar aos clientes"));
    await user.click(button("Abrir ficha"));
    await screen.findByRole("heading", { name: "Cliente de Exemplo" });
    await user.click(button("Cancelar convite"));
    await screen.findByText("Acesso encerrado.");
    await user.click(button("Encerrar acesso"));
    await waitFor(() =>
      expect(
        screen.queryByRole("heading", { name: "Cliente de Exemplo" }),
      ).toBeNull(),
    );
  });
  it("keeps unknown and incomplete values separate; a revoked read shows only the error", async () => {
    mockApi(
      { own: [one], sharedWith: [], contact: { email: null, whatsapp: null } },
      {
        ...record,
        current: { ...point, complete: false },
        previous: null,
        email: null,
        whatsapp: null,
        goals: [],
        positionCount: null,
        sourceReferences: [],
        meetingDate: null,
      },
    );
    const user = userEvent.setup();
    renderDesk();
    await user.click(
      await screen.findByRole("button", { name: "Abrir ficha" }),
    );
    await screen.findByText("Saldo parcial");
    expect(screen.getByText("Sem revisão anterior")).toBeTruthy();
    expect(screen.getByText("Nenhuma meta cadastrada.")).toBeTruthy();
    expect(screen.queryByRole("link", { name: "WhatsApp" })).toBeNull();
    cleanup();
    mockApi(
      { own: [one], sharedWith: [], contact: { email: null, whatsapp: null } },
      {
        ...record,
        current: null,
        contributionMonth: undefined,
        previous: null,
        email: null,
        whatsapp: null,
        goals: [],
        sourceReferences: [],
        meetingDate: null,
      },
    );
    renderDesk();
    await user.click(
      await screen.findByRole("button", { name: "Abrir ficha" }),
    );
    await screen.findByText("Sem posição cadastrada");
    const agenda = screen.getByRole("navigation", { name: "Pauta da reunião" });
    expect(
      within(agenda).queryByRole("link", { name: "Aporte do mês" }),
    ).toBeNull();
    cleanup();
    mockApi({
      own: [one],
      sharedWith: [],
      contact: { email: null, whatsapp: null },
    });
    const original = fetcher.getMockImplementation()!;
    fetcher.mockImplementation((path, opts) =>
      String(path).includes("?id=")
        ? Promise.resolve(json({ message: "Acesso revogado." }, 404))
        : original(path, opts),
    );
    renderDesk();
    await user.click(
      await screen.findByRole("button", { name: "Abrir ficha" }),
    );
    expect((await screen.findByRole("alert")).textContent).toBe(
      "Acesso revogado.",
    );
    expect(
      screen.queryByRole("navigation", { name: "Pauta da reunião" }),
    ).toBeNull();
  });
  it("explains pending invitations without drawing a second empty card on mobile", async () => {
    mockApi({ ...base, own: [waiting] });
    renderDesk();
    expect(await screen.findByText("Aguardando confirmação")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Abrir ficha" })).toBeNull();
  });
  it("shows loading/API errors and network errors without prior records leaking", async () => {
    fetcher.mockResolvedValue(json({}, 503));
    renderDesk();
    expect(screen.getByText("Carregando vínculos…")).toBeTruthy();
    await screen.findByText("Não foi possível continuar.");
    cleanup();
    mockApi();
    const user = userEvent.setup();
    renderDesk();
    await screen.findByText("Convide seu primeiro cliente");
    await user.type(
      screen.getByLabelText("E-mail do cliente"),
      "cliente@example.test",
    );
    fetcher.mockRejectedValueOnce("network");
    await user.click(button("Criar convite"));
    await screen.findByText("Não foi possível continuar.");
    fetcher.mockRejectedValueOnce(new Error("Conexão interrompida."));
    await user.click(button("Criar convite"));
    await screen.findByText("Conexão interrompida.");
  });
});

describe("fictitious public demo", () => {
  afterEach(() => localStorage.removeItem("investlab:planner-demo:v1"));

  it("shows a comparable synthetic change and permits reviewing and editing", async () => {
    const user = userEvent.setup();
    render(<PlannerDemo />);
    expect(screen.getByText("R$ 2.550,00")).toBeTruthy();
    await user.click(button("Gerar resumo"));
    const draft = screen.getByRole<HTMLTextAreaElement>("textbox", {
      name: "Resumo para revisar",
    });
    const original = draft.value;
    expect(original).toContain("Fontes da posição atual: Extrato (30/11/2026)");
    expect(original).toContain("Não separa aportes de rendimento.");

    await user.type(draft, " final");
    expect(draft.value).toBe(original + " final");
    await user.click(button("Salvar resumo"));
    expect(screen.getByRole("status").textContent).toContain(
      "Resumo salvo neste navegador",
    );

    await user.click(button("Restaurar original"));
    const dialog = screen.getByRole("alertdialog", {
      name: "Restaurar o resumo original?",
    });
    await user.click(
      within(dialog).getByRole("button", { name: "Restaurar texto" }),
    );
    expect(draft.value).toBe(original);

    await user.click(button("Voltar ao último salvo"));
    expect(draft.value).toBe(original + " final");
  });
});

it("wires the planner route to the single workspace with private metadata", async () => {
  vi.stubGlobal("fetch", fetcher);
  fetcher.mockResolvedValue(json(base));
  const query = new QueryClient();
  render(
    <QueryClientProvider client={query}>
      <PlannerPage />
    </QueryClientProvider>,
  );
  expect(metadata.robots).toEqual({ index: false, follow: false });
  expect(screen.getByRole("main", { name: "Área do Planejador" })).toBeTruthy();
  expect(await screen.findByText("Convide seu primeiro cliente")).toBeTruthy();
  cleanup();
  query.clear();
});

it("shows factual reference and same-month amounts in both list and ficha", async () => {
  const monthlyTarget = {
    month: "2026-11",
    targetCents: "800000",
    contributionCents: "0",
    remainingCents: "800000",
  };
  const reference = { referenceDate: "2026-10-01", source: "B3", stale: true };
  const user = userEvent.setup();
  mockApi(
    {
      ...base,
      own: [
        { ...one, monthlyTarget, reference },
        {
          ...one,
          id: second,
          monthlyTarget: {
            ...monthlyTarget,
            targetCents: null,
            contributionCents: null,
            remainingCents: null,
          },
        },
        {
          ...one,
          id: "third",
          monthlyTarget: { ...monthlyTarget, remainingCents: "0" },
        },
      ],
    },
    {
      ...record,
      reference,
      monthlyTarget: {
        ...monthlyTarget,
        contributionCents: "900000",
        remainingCents: "-100000",
      },
    },
  );
  renderDesk();
  await screen.findByText(/Faltam/);
  expect(
    screen.getByText(/Meta: Não definida · Aporte: Não informado/),
  ).toBeTruthy();
  expect(screen.getByText(/Meta atingida/)).toBeTruthy();
  await user.click(screen.getAllByRole("button", { name: "Abrir ficha" })[0]);
  await screen.findByText(/Acima da meta/);
  expect(screen.getAllByText("Dados há mais de 35 dias")).toHaveLength(2);
});
it("edits and completes the private next step and explicitly saves a draft to history", async () => {
  const user = userEvent.setup();
  const next = { text: "Revisar meta", dueDate: null, completed: false };
  const detail = {
    ...record,
    nextAction: null,
    meetingHistory: [
      {
        id: "r1",
        savedAt: "2026-11-01T15:00:00Z",
        summary: "Resumo anterior",
        nextAction: { ...next, dueDate: "2026-11-10", completed: true },
      },
      {
        id: "r0",
        savedAt: "2026-10-01T15:00:00Z",
        summary: "Resumo sem prazo",
        nextAction: next,
      },
    ],
  };
  fetcher.mockImplementation(async (path, options) => {
    if (options?.method === "POST") {
      const data = JSON.parse(options.body);
      if (data.action === "save-next-actions") detail.nextAction = data.next;
      return json({ ok: true });
    }
    return json(
      String(path).includes("?id=") ? detail : { ...base, own: [one] },
    );
  });
  renderDesk();
  await user.click(await screen.findByRole("button", { name: "Abrir ficha" }));
  await user.click(
    await screen.findByRole("button", { name: "Registrar próximo passo" }),
  );
  await user.type(screen.getByLabelText("Ação combinada"), next.text);
  await user.click(button("Adicionar outra ação"));
  await user.type(screen.getByLabelText("Ação combinada 2"), "Rever extrato");
  await user.click(button("Adicionar outra ação"));
  await user.type(screen.getByLabelText("Ação combinada 3"), "Checar aporte");
  await user.selectOptions(
    screen.getByLabelText("Responsável pela ação 3 (opcional)"),
    "planner",
  );
  await user.click(button("Salvar próximos passos"));
  await screen.findByText("Rever extrato");
  expect(
    fetcher.mock.calls.some(([, options]) => {
      if (!options?.body) return false;
      const saved = JSON.parse(options.body);
      return (
        saved.action === "save-next-actions" &&
        saved.next.additional[0].responsible === null &&
        saved.next.additional[1].responsible === "planner"
      );
    }),
  ).toBe(true);
  expect(screen.getAllByText("Pendente")).toHaveLength(3);
  expect(screen.queryByText(/^Prazo:/)).toBeNull();
  await user.click(button("Concluir ação"));
  await screen.findByRole("button", { name: "Reabrir ação" });
  await user.click(button("Reabrir ação"));
  await screen.findByRole("button", { name: "Concluir ação" });
  await user.click(button("Editar próximo passo"));
  expect(screen.getByLabelText<HTMLInputElement>("Ação combinada").value).toBe(
    next.text,
  );
  await user.click(button("Cancelar edição"));
  await user.click(button("Gerar resumo"));
  const summary = screen.getByRole("textbox", { name: "Resumo para revisar" });
  await user.clear(summary);
  await user.type(summary, "Resumo guardado manualmente");
  await user.click(button("Guardar no histórico"));
  await waitFor(() =>
    expect(
      screen.queryByRole("textbox", { name: "Resumo para revisar" }),
    ).toBeNull(),
  );
  expect(screen.getByText("Resumo anterior")).toBeTruthy();
  expect(
    screen.getByText(/Próximo passo: Revisar meta · Prazo:/).textContent,
  ).toContain("10/11/2026");
  expect(
    fetcher.mock.calls.some(
      ([, opts]) =>
        opts?.body &&
        JSON.parse(opts.body).summary === "Resumo guardado manualmente",
    ),
  ).toBe(true);
});

it("keeps private drafts and next actions editable after a failure", async () => {
  const user = userEvent.setup();
  fetcher.mockImplementation(async (path, options) => {
    if (options?.method === "POST")
      return json({ message: "Falha fictícia" }, 503);
    return json(
      String(path).includes("?id=")
        ? {
            ...record,
            nextAction: {
              text: "Ação com prazo",
              dueDate: "2026-12-22",
              completed: false,
            },
          }
        : { ...base, own: [one] },
    );
  });
  renderDesk();
  await user.click(await screen.findByRole("button", { name: "Abrir ficha" }));
  expect(await screen.findByText("Prazo: 22/12/2026")).toBeTruthy();
  await user.click(button("Editar próximo passo"));
  const field = screen.getByLabelText("Ação combinada");
  await user.clear(field);
  const actionForm = field.closest("form")!;
  fireEvent.submit(actionForm);
  expect(
    fetcher.mock.calls.filter(([, opts]) => opts?.method === "POST"),
  ).toHaveLength(0);
  await user.type(field, "Ainda não salva");
  await user.click(button("Salvar próximo passo"));
  await screen.findByText("Falha fictícia");
  expect(screen.getByLabelText<HTMLInputElement>("Ação combinada").value).toBe(
    "Ainda não salva",
  );
  await user.click(button("Gerar resumo"));
  await user.click(button("Guardar no histórico"));
  await screen.findByText("Falha fictícia");
  expect(
    screen.getByRole("textbox", { name: "Resumo para revisar" }),
  ).toBeTruthy();
});
