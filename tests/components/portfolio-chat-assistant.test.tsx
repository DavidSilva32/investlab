// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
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
import type { UserEvent } from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/image", () => ({
  default: ({
    alt,
    className,
    src,
  }: {
    alt: string;
    className?: string;
    src: string;
  }) => (
    <span role="img" aria-label={alt} className={className} data-src={src} />
  ),
}));
vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    onNavigate,
    ...props
  }: React.AnchorHTMLAttributes<HTMLAnchorElement> & {
    href: string;
    onNavigate?: () => void;
  }) => (
    <a
      href={href}
      {...props}
      onClick={
        onNavigate &&
        ((event) => {
          event.preventDefault();
          onNavigate();
        })
      }
    >
      {children}
    </a>
  ),
}));
vi.mock("@/components/ui/chart", () => ({
  ChartContainer: ({
    children,
    ...props
  }: React.PropsWithChildren<Record<string, unknown>>) => (
    <div {...props}>{children}</div>
  ),
  ChartTooltip: ({ content }: { content: React.ReactNode }) => <>{content}</>,
  ChartTooltipContent: () => <span />,
}));
vi.mock("recharts", () => ({
  Cell: ({ fill }: { fill: string }) => <span data-fill={fill} />,
  Pie: ({ children }: React.PropsWithChildren) => <div>{children}</div>,
  PieChart: ({ children }: React.PropsWithChildren) => <div>{children}</div>,
}));

vi.mock("@/components/portfolio-chat-microphone", async () => {
  const { forwardRef, useImperativeHandle, useState } = await import("react");
  return {
    PortfolioChatMicrophone: forwardRef<
      { finalizeAndSubmit: () => void },
      {
        onTranscript: (transcript: string) => void;
        onSubmitTranscript: (transcript: string) => void;
        onRecordingChange: (recording: boolean) => void;
      }
    >(function MockPortfolioChatMicrophone(
      { onTranscript, onSubmitTranscript, onRecordingChange },
      ref,
    ) {
      const [active, setActive] = useState(false);
      const [recognizedText, setRecognizedText] = useState("texto reconhecido");
      useImperativeHandle(
        ref,
        () => ({
          finalizeAndSubmit() {
            setActive(false);
            onRecordingChange(false);
            onSubmitTranscript(recognizedText);
          },
        }),
        [recognizedText, onRecordingChange, onSubmitTranscript],
      );
      return (
        <>
          <button
            type="button"
            onClick={() => onTranscript("texto reconhecido")}
          >
            Simular audio
          </button>
          <button
            type="button"
            onClick={() => {
              setRecognizedText("texto reconhecido");
              setActive(true);
              onRecordingChange(true);
            }}
          >
            Simular gravação ativa
          </button>
          <button
            type="button"
            onClick={() => {
              setRecognizedText("");
              setActive(true);
              onRecordingChange(true);
            }}
          >
            Simular gravação sem fala
          </button>
          {active && <span>Gravando</span>}
        </>
      );
    }),
  };
});

import { PortfolioChatAssistant } from "@/components/portfolio-chat-assistant";

const ownerReserveId = "be4f311c-aaec-445c-8bcf-d528b166e174";

function renderAssistant(supportUrl?: string) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  });
  const view = (url?: string) => (
    <QueryClientProvider client={queryClient}>
      <PortfolioChatAssistant supportUrl={url} />
    </QueryClientProvider>
  );
  const rendered = render(view(supportUrl));
  return {
    ...rendered,
    setSupportUrl: (url?: string) => rendered.rerender(view(url)),
  };
}

function jsonResponse(body: unknown, ok = true) {
  return Promise.resolve({
    ok,
    json: async () => body,
    headers: { get: () => null },
  });
}

function equityPosition(
  id: string,
  issuer: string,
  canonicalValueCents: string | null,
  totalValue: string | null = null,
) {
  return {
    id,
    product: "Ação ordinária",
    assetCode: id.toUpperCase(),
    issuer,
    institution: null,
    totalValue,
    canonicalValueCents,
    classification: {
      assetClass: "Renda variável",
      subClass: "Ação ordinária",
      geography: "Brasil",
    },
  };
}

async function revealSuggestions(user: UserEvent) {
  const input = screen.getByRole("textbox", {
    name: "Escreva uma pergunta para o assistente",
  });
  await user.type(input, "Qual é o melhor investimento?");
  await user.keyboard("{Enter}");
  await screen.findByRole("group", { name: "Perguntas rápidas" });
}

async function askQuestion(user: UserEvent, question: string) {
  await user.type(
    screen.getByRole("textbox", {
      name: "Escreva uma pergunta para o assistente",
    }),
    question,
  );
  await user.keyboard("{Enter}");
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("PortfolioChatAssistant", () => {
  it("offers reserve coverage and month-summary starters with distinct authenticated read requests", async () => {
    const user = userEvent.setup();
    const query = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse({ message: "Cobertura estimada: 3,5 meses." }),
      )
      .mockResolvedValueOnce(
        jsonResponse({ message: "Entradas realizadas: sem dados." }),
      );
    vi.stubGlobal(
      "fetch",
      vi.fn((url, init) =>
        url === "/api/portfolio/chat/query"
          ? query(url, init)
          : jsonResponse({ objectives: [] }),
      ),
    );
    renderAssistant();
    const open = () =>
      user.click(
        screen.getByRole("button", { name: "Abrir assistente da carteira" }),
      );
    await open();
    await user.click(screen.getByRole("button", { name: "Mais consultas" }));
    await user.click(
      screen.getByRole("button", { name: "Cobertura da reserva" }),
    );
    await screen.findByText("Cobertura estimada: 3,5 meses.");
    expect(JSON.parse(query.mock.calls[0][1].body)).toEqual({
      intent: "reserve-status",
    });
    await user.keyboard("{Escape}");
    await open();
    await user.click(screen.getByRole("button", { name: "Mais consultas" }));
    await user.click(
      screen.getByRole("button", { name: "Finanças deste mês" }),
    );
    await screen.findByText("Entradas realizadas: sem dados.");
    expect(JSON.parse(query.mock.calls[1][1].body)).toMatchObject({
      intent: "finance-summary",
      month: expect.stringMatching(/^20\d{2}-\d{2}$/),
    });
    await askQuestion(user, "Resumo financeiro de novembro e dezembro");
    expect(screen.getByText(/Posso resumir um mês por vez/)).toBeTruthy();
    expect(query).toHaveBeenCalledTimes(2);
  });

  it("guides explicit help back to the WhatsApp shortcut without opening it", async () => {
    const user = userEvent.setup();
    const fetchMock = vi
      .fn()
      .mockImplementation(() => jsonResponse({ objectives: [] }));
    vi.stubGlobal("fetch", fetchMock);
    const open = vi.spyOn(window, "open").mockImplementation(() => null);
    const supportLink = () =>
      screen.queryByRole("link", { name: "Falar com suporte pelo WhatsApp" });
    renderAssistant("https://wa.me/447700900123");
    const chat = () =>
      screen.queryByRole("button", { name: "Abrir assistente da carteira" });
    expect(supportLink()?.getAttribute("target")).toBe("_blank");
    expect(supportLink()?.getAttribute("rel")).toBe("noopener noreferrer");
    expect(supportLink()?.nextElementSibling).toBe(chat());
    await user.tab();
    expect(document.activeElement).toBe(supportLink());
    await user.click(chat()!);
    expect(supportLink()).toBeNull();
    await askQuestion(user, "Quero relatar um bug no app");
    const reveal = await screen.findByRole("button", {
      name: "Mostrar atalho do WhatsApp",
    });
    expect(screen.getByText(/Não envie senhas, tokens/)).toBeTruthy();
    await user.click(reveal);
    await waitFor(() => expect(document.activeElement).toBe(supportLink()));
    expect(supportLink()?.getAttribute("href")).toBe(
      "https://wa.me/447700900123",
    );
    expect(
      screen.queryByRole("dialog", { name: "Assistente da carteira" }),
    ).toBeNull();
    expect(open).not.toHaveBeenCalled();
    expect(
      fetchMock.mock.calls.every(
        ([url]) => url === "/api/portfolio/objectives",
      ),
    ).toBe(true);
  });

  it("shows the emergency-reserve destination for a location question, not an amount prompt", async () => {
    const user = userEvent.setup();
    const fetchMock = vi
      .fn()
      .mockImplementation(() => jsonResponse({ objectives: [] }));
    vi.stubGlobal("fetch", fetchMock);
    renderAssistant();
    await user.click(
      screen.getByRole("button", { name: "Abrir assistente da carteira" }),
    );
    await askQuestion(user, "aonde eu vejo a reserva?");
    const link = await screen.findByRole("link", {
      name: "Abrir reserva de emergência",
    });
    expect(link.getAttribute("href")).toBe(
      "/carteira?panel=objectives&objective=reserve",
    );
    expect(
      screen.getByText("Na Carteira, abra Objetivos → Reserva de emergência."),
    ).toBeTruthy();
    expect(
      screen.queryByRole("button", { name: "Quanto tenho em um objetivo?" }),
    ).toBeNull();
    expect(
      fetchMock.mock.calls.every(
        ([url]) => url === "/api/portfolio/objectives",
      ),
    ).toBe(true);
    await user.click(link);
    expect(
      screen.queryByRole("dialog", { name: "Assistente da carteira" }),
    ).toBeNull();
  });

  it("offers both legitimate destinations when the statement is ambiguous", async () => {
    const user = userEvent.setup();
    const fetchMock = vi
      .fn()
      .mockImplementation(() => jsonResponse({ objectives: [] }));
    vi.stubGlobal("fetch", fetchMock);
    renderAssistant();
    await user.click(
      screen.getByRole("button", { name: "Abrir assistente da carteira" }),
    );
    await askQuestion(user, "Onde vejo meu extrato?");
    expect(
      (
        await screen.findByRole("link", {
          name: "Abrir movimentações da carteira",
        })
      ).getAttribute("href"),
    ).toBe("/carteira?view=movements");
    expect(
      screen.getByRole("link", { name: "Abrir Finanças" }).getAttribute("href"),
    ).toBe("/financas");
    expect(
      fetchMock.mock.calls.every(
        ([url]) => url === "/api/portfolio/objectives",
      ),
    ).toBe(true);
  });

  it("returns focus normally if support is withdrawn while closing the chat", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(() => jsonResponse({ objectives: [] })),
    );
    const assistant = renderAssistant("https://wa.me/447700900123");
    const launcher = () =>
      screen.getByRole("button", { name: "Abrir assistente da carteira" });
    await user.click(launcher());
    await askQuestion(user, "Quero falar com o suporte");
    const action = await screen.findByRole("button", {
      name: "Mostrar atalho do WhatsApp",
    });
    fireEvent.click(action);
    assistant.setSupportUrl();
    await waitFor(() => expect(document.activeElement).toBe(launcher()));
    expect(
      screen.queryByRole("link", { name: "Falar com suporte pelo WhatsApp" }),
    ).toBeNull();
  });

  it("does not offer a broken shortcut when help is unavailable", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(() => jsonResponse({ objectives: [] })),
    );
    renderAssistant();
    await user.click(
      screen.getByRole("button", { name: "Abrir assistente da carteira" }),
    );
    await askQuestion(user, "Quero reportar um bug no app");
    expect(
      await screen.findByText(/O atalho de suporte não está disponível/),
    ).toBeTruthy();
    expect(
      screen.queryByRole("button", { name: "Mostrar atalho do WhatsApp" }),
    ).toBeNull();
  });

  it.each([
    ["Rendimento da reserva", "reserve-yield"],
    ["Comparar gastos", "finance-compare"],
    ["Pendências na B3", "reconciliation-status"],
  ])("opens %s as the existing %s query", async (label, intent) => {
    const user = userEvent.setup();
    const calls: Record<string, unknown>[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        if (!String(input).includes("/api/portfolio/chat/query"))
          return jsonResponse({ objectives: [] });
        calls.push(JSON.parse(String(init?.body)));
        return jsonResponse({ message: "Resposta de teste do assistente." });
      }),
    );
    renderAssistant();
    await user.click(
      screen.getByRole("button", { name: "Abrir assistente da carteira" }),
    );
    const welcome = screen.getByRole("group", {
      name: "Sugestões para começar",
    });
    await user.click(within(welcome).getByRole("button", { name: label }));
    await screen.findByText("Resposta de teste do assistente.");
    expect(calls).toEqual([expect.objectContaining({ intent })]);
    expect(
      screen.queryByRole("group", { name: "Sugestões para começar" }),
    ).toBeNull();
  });

  it("shows default reserve metrics immediately and recalculates the same month", async () => {
    const user = userEvent.setup();
    const calls: Record<string, unknown>[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn((url: RequestInfo | URL, init?: RequestInit) => {
        if (!String(url).includes("/api/portfolio/chat/query"))
          return jsonResponse({ objectives: [] });
        const call = JSON.parse(String(init?.body));
        calls.push(call);
        return jsonResponse({
          message: "Explicação comprida",
          reserveYield: {
            month: "2026-12",
            dailyGrossCents: "289",
            monthProjectionGrossCents:
              call.cdiPercentage === 120 ? "7099" : "5912",
            monthObservedRateScenarioGrossCents: null,
            projectionUsesOnlyLatestRate: true,
            projectedMonthCount: 22,
            balanceCents: "580000",
            balanceDate: "2026-11-29",
            cdiPercentage: call.cdiPercentage ?? 100,
            cdiPercentageDefaulted: call.cdiPercentage === undefined,
            latestCdiDate: "2026-12-01",
            latestDailyRatePercent: "0.05",
          },
        });
      }),
    );
    renderAssistant();
    await user.click(
      screen.getByRole("button", { name: "Abrir assistente da carteira" }),
    );
    await user.click(
      screen.getByRole("button", { name: "Rendimento da reserva" }),
    );
    expect(await screen.findByText("Projeção do mês")).toBeTruthy();
    expect(screen.getByText(/59,12/)).toBeTruthy();
    expect(screen.getByText(/100% do CDI \(padrão\)/)).toBeTruthy();
    expect(screen.queryByText("Explicação comprida")).toBeNull();
    await askQuestion(user, "Mas e a 120%?");
    expect(await screen.findByText(/70,99/)).toBeTruthy();
    expect(screen.getByText(/120% do CDI/)).toBeTruthy();
    expect(calls).toEqual([
      { intent: "reserve-yield" },
      { intent: "reserve-yield", month: "2026-12", cdiPercentage: 120 },
    ]);
  });

  it("clarifies the CDI percentage without losing the selected month", async () => {
    const user = userEvent.setup();
    const calls: Record<string, unknown>[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        if (!String(input).includes("/api/portfolio/chat/query"))
          return jsonResponse({ objectives: [] });
        const body = JSON.parse(String(init?.body));
        calls.push(body);
        return body.cdiPercentage
          ? jsonResponse({ message: "Rendimento bruto estimado." })
          : jsonResponse({
              message: "A quanto do CDI ela rende?",
              clarification: "cdi_percentage",
            });
      }),
    );
    renderAssistant();
    await user.click(
      screen.getByRole("button", { name: "Abrir assistente da carteira" }),
    );
    await askQuestion(
      user,
      "Quanto pingou no meu fundo de emergência em outubro de 2026?",
    );
    await screen.findByText("A quanto do CDI ela rende?");
    await askQuestion(user, "0% do CDI");
    await screen.findByText(/Informe um percentual do CDI maior que zero/);
    await askQuestion(user, "E se render a 105,5% do CDI?");
    await screen.findByText("Rendimento bruto estimado.");
    await askQuestion(user, "Qual é o melhor investimento?");
    await screen.findByRole("group", { name: "Perguntas rápidas" });
    await askQuestion(user, "A 110% do CDI?");
    expect(
      await screen.findAllByText("Rendimento bruto estimado."),
    ).toHaveLength(1);
    expect(calls).toEqual([
      { intent: "reserve-yield", month: "2026-10" },
      { intent: "reserve-yield", month: "2026-10", cdiPercentage: 105.5 },
    ]);
  });

  it("clarifies an ambiguous leftover without requesting data, and preserves month and account in follow-ups", async () => {
    const user = userEvent.setup();
    const calls: Record<string, unknown>[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        if (!String(input).includes("/api/portfolio/chat/query"))
          return jsonResponse({ objectives: [] });
        const body = JSON.parse(String(init?.body));
        calls.push(body);
        return jsonResponse({
          message: `Sobra ${calls.length}`,
          ...(calls.length !== 3
            ? {
                leftoverContext: {
                  month: body.month,
                  accountScope: body.accountScope,
                  view: body.leftoverView,
                },
              }
            : {}),
        });
      }),
    );
    renderAssistant();
    await user.click(
      screen.getByRole("button", { name: "Abrir assistente da carteira" }),
    );
    await askQuestion(user, "Quanto sobrou no Nubank em novembro de 2026?");
    await screen.findByText(
      /resultado registrado do mês.*saldo da conta.*sobra projetada/i,
    );
    expect(calls).toHaveLength(0);
    await askQuestion(user, "O resultado registrado");
    await screen.findByText("Sobra 1");
    await askQuestion(user, "E em dezembro de 2026?");
    await screen.findByText("Sobra 2");
    await askQuestion(user, "E a sobra projetada, no geral?");
    await screen.findByText("Sobra 3");
    await askQuestion(user, "Quanto sobrou ontem?");
    await screen.findByText(/Consigo consultar a sobra por um mês/i);
    expect(calls).toEqual([
      {
        intent: "finance-leftover",
        leftoverView: "recorded",
        month: "2026-11",
        accountScope: "nubank",
      },
      {
        intent: "finance-leftover",
        leftoverView: "recorded",
        month: "2026-12",
        accountScope: "nubank",
      },
      {
        intent: "finance-leftover",
        leftoverView: "projected",
        month: "2026-12",
      },
    ]);
  });

  it("keeps the context of monthly spending through comparison and breakdown, but not across topics", async () => {
    const user = userEvent.setup();
    const calls: Record<string, unknown>[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        if (!String(input).includes("/api/portfolio/chat/query"))
          return jsonResponse({ objectives: [] });
        const body = JSON.parse(String(init?.body));
        calls.push(body);
        return jsonResponse({
          message: `Resposta ${calls.length}`,
          ...(body.intent === "finance-compare"
            ? {
                financeContext: {
                  month: body.month,
                  compareMonth: body.compareMonth,
                },
              }
            : {}),
        });
      }),
    );
    renderAssistant();
    await user.click(
      screen.getByRole("button", { name: "Abrir assistente da carteira" }),
    );
    await askQuestion(user, "Quanto gastei em dezembro de 2026?");
    await screen.findByText("Resposta 1");
    await askQuestion(user, "E no passado?");
    await screen.findByText("Resposta 2");
    await askQuestion(user, "O que mais pesou nessa diferença?");
    await screen.findByText("Resposta 3");
    await askQuestion(user, "Quanto rende a reserva de emergência?");
    await screen.findByText("Resposta 4");
    await askQuestion(user, "E no anterior?");
    await screen.findByRole("group", { name: "Perguntas rápidas" });
    expect(calls).toEqual([
      { intent: "finance-compare", month: "2026-12", financeView: "expenses" },
      {
        intent: "finance-compare",
        month: "2026-11",
        compareMonth: "2026-12",
        financeView: "expenses",
      },
      {
        intent: "finance-compare",
        month: "2026-11",
        compareMonth: "2026-12",
        financeView: "expense-drivers",
      },
      { intent: "reserve-yield" },
    ]);
  });

  it("does not execute either query until the ambiguous reply identifies an option", async () => {
    const user = userEvent.setup();
    const calls: Record<string, unknown>[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        if (!String(input).includes("/api/portfolio/chat/query"))
          return jsonResponse({ objectives: [] });
        calls.push(JSON.parse(String(init?.body)));
        return jsonResponse({ message: "Comparação de gastos." });
      }),
    );
    renderAssistant();
    await user.click(
      screen.getByRole("button", { name: "Abrir assistente da carteira" }),
    );
    await askQuestion(
      user,
      "Quanto pinga na reserva e eu gastei mais em novembro de 2026 contra outubro de 2026?",
    );
    await screen.findByRole("group", { name: "Perguntas rápidas" });
    await askQuestion(user, "isso");
    expect(calls).toEqual([]);
    await askQuestion(user, "a segunda");
    await screen.findByText("Comparação de gastos.");
    expect(calls).toEqual([
      { intent: "finance-compare", month: "2026-11", compareMonth: "2026-10" },
    ]);
  });

  it("routes concentration and reconciliation paraphrases to separate read-only calls", async () => {
    const user = userEvent.setup();
    const bodies: Record<string, unknown>[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        if (!String(input).includes("/api/portfolio/chat/query"))
          return jsonResponse({ objectives: [] });
        const body = JSON.parse(String(init?.body));
        bodies.push(body);
        return jsonResponse({
          message:
            body.intent === "portfolio-concentration"
              ? "Classes com maior peso."
              : "Pendência em PETR4.",
        });
      }),
    );
    renderAssistant();
    await user.click(
      screen.getByRole("button", { name: "Abrir assistente da carteira" }),
    );
    await askQuestion(
      user,
      "Como tá a distribuição da minha carteira por classe?",
    );
    await screen.findByText("Classes com maior peso.");
    await askQuestion(user, "Quais compras de PETR4 não bateram com a B3?");
    await screen.findByText("Pendência em PETR4.");
    await askQuestion(user, "Quais compras não bateram com a B3 mês passado?");
    await screen.findByText(/Só consigo consultar o estado atual/);
    expect(bodies).toEqual([
      { intent: "portfolio-concentration", dimension: "class" },
      {
        intent: "reconciliation-status",
        query: "PETR4",
        mode: "pending",
        side: "BUY",
      },
    ]);
  });

  it("asks for one ticker and does not substitute today's allocation for history", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn((_input: RequestInfo | URL) =>
      jsonResponse({ objectives: [] }),
    );
    vi.stubGlobal("fetch", fetchMock);
    renderAssistant();
    await user.click(
      screen.getByRole("button", { name: "Abrir assistente da carteira" }),
    );
    await askQuestion(
      user,
      "Quais pendências de PETR4 e VALE3 na conciliação?",
    );
    await screen.findByText(/Qual ticker da B3/);
    await askQuestion(user, "Onde meu dinheiro tava concentrado ontem?");
    await screen.findByText(/Revisão mensal da carteira/);
    expect(
      fetchMock.mock.calls.some(([input]) =>
        String(input).includes("/api/portfolio/chat/query"),
      ),
    ).toBe(false);
  });

  it("accepts a typed choice for the planning suggestion", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn(() => jsonResponse({ objectives: [] })),
    );
    renderAssistant();
    await user.click(
      screen.getByRole("button", { name: "Abrir assistente da carteira" }),
    );
    await askQuestion(user, "Cenário");
    await screen.findByRole("link", { name: "Quero simular um plano" });
    await askQuestion(user, "isso");
    await screen.findByText("Você ainda não tem objetivos cadastrados.");
  });

  it("keeps three opening suggestions and reveals portfolio shortcuts on demand", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn(() => jsonResponse({ objectives: [] })),
    );
    renderAssistant();
    await user.click(
      screen.getByRole("button", { name: "Abrir assistente da carteira" }),
    );
    const welcome = screen.getByRole("group", {
      name: "Sugestões para começar",
    });
    expect(welcome.closest('[role="log"]')).toBeTruthy();
    expect(welcome.closest("form")).toBeNull();
    expect(within(welcome).getAllByRole("button")).toHaveLength(4);
    expect(
      within(welcome).queryByRole("button", { name: "Patrimônio" }),
    ).toBeNull();
    const more = within(welcome).getByRole("button", {
      name: "Mais consultas",
    });
    expect(more.getAttribute("aria-expanded")).toBe("false");
    await user.click(more);
    expect(more.getAttribute("aria-expanded")).toBe("true");
    const quick = within(welcome).getByRole("button", { name: "Patrimônio" });
    expect(quick.className).toBe(
      within(welcome).getByRole("button", { name: "Rendimento da reserva" })
        .className,
    );
    expect(within(welcome).getByRole("button", { name: "FIIs" })).toBeTruthy();
    await user.click(more);
    expect(within(welcome).queryByRole("button", { name: "FIIs" })).toBeNull();
  });

  it("keeps the message field flexible while composer controls retain their size", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => jsonResponse({ objectives: [] })),
    );
    renderAssistant();
    await userEvent
      .setup()
      .click(
        screen.getByRole("button", { name: "Abrir assistente da carteira" }),
      );

    const input = screen.getByRole("textbox", {
      name: "Escreva uma pergunta para o assistente",
    });
    const form = input.closest("form");

    expect(form?.className).toContain("min-w-0");
    expect(input.className).toContain("flex-1");
    expect(
      form?.querySelector('[aria-label="Enviar mensagem"]')?.className,
    ).toContain("shrink-0");
  });

  it("answers the opening portfolio shortcut from the current summary", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn(() =>
      jsonResponse({
        objectives: [],
        destinationSummary: { knownTotal: 123.45 },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);
    renderAssistant();
    await user.click(
      screen.getByRole("button", { name: "Abrir assistente da carteira" }),
    );
    await user.click(screen.getByRole("button", { name: "Mais consultas" }));
    await user.click(screen.getByRole("button", { name: "Patrimônio" }));

    expect(await screen.findByText(/R\$ 123,45/)).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("answers a class query from the quick action chips", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn((input: RequestInfo | URL) =>
      String(input).includes("/api/portfolio/chat/query")
        ? jsonResponse({ message: "Valor acompanhado em FIIs: R$ 100,00." })
        : jsonResponse({ objectives: [] }),
    );
    vi.stubGlobal("fetch", fetchMock);
    renderAssistant();
    await user.click(
      screen.getByRole("button", { name: "Abrir assistente da carteira" }),
    );
    await user.click(screen.getByRole("button", { name: "Mais consultas" }));
    await user.click(screen.getByRole("button", { name: "FIIs" }));

    expect(await screen.findByText(/Valor acompanhado em FIIs/)).toBeTruthy();
    expect(
      fetchMock.mock.calls.some(([input]) =>
        String(input).includes("/api/portfolio/chat/query"),
      ),
    ).toBe(true);
  });

  it("answers a quick class query while objective data is still loading", async () => {
    const user = userEvent.setup();
    let resolveObjectives!: (
      response: Awaited<ReturnType<typeof jsonResponse>>,
    ) => void;
    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL) =>
        String(input).includes("/api/portfolio/chat/query")
          ? jsonResponse({ message: "Valor de FIIs consultado." })
          : new Promise<Awaited<ReturnType<typeof jsonResponse>>>((resolve) => {
              resolveObjectives = resolve;
            }),
      ),
    );
    renderAssistant();
    await user.click(
      screen.getByRole("button", { name: "Abrir assistente da carteira" }),
    );
    await screen.findByRole("group", { name: "Sugestões para começar" });
    await user.click(screen.getByRole("button", { name: "Mais consultas" }));
    await user.click(screen.getByRole("button", { name: "FIIs" }));

    expect(await screen.findByText("Valor de FIIs consultado.")).toBeTruthy();
    await act(async () =>
      resolveObjectives(await jsonResponse({ objectives: [] })),
    );
  });

  it("holds the opening portfolio shortcut through an objectives error and retry", async () => {
    const user = userEvent.setup();
    const fetchMock = vi
      .fn()
      .mockImplementationOnce(() => jsonResponse({ message: "Falha" }, false))
      .mockImplementationOnce(() =>
        jsonResponse({
          objectives: [],
          destinationSummary: { knownTotal: 234.56 },
        }),
      );
    vi.stubGlobal("fetch", fetchMock);
    renderAssistant();
    await user.click(
      screen.getByRole("button", { name: "Abrir assistente da carteira" }),
    );
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    await user.click(screen.getByRole("button", { name: "Mais consultas" }));
    await user.click(screen.getByRole("button", { name: "Patrimônio" }));

    expect(await screen.findByText(/R\$ 234,56/)).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("lists current equities using the portfolio chat query endpoint", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      void init;
      return String(input).includes("/api/portfolio/chat/query")
        ? jsonResponse({
            message: "Encontrei 1 posição(ões) em Ações e BDRs.",
            items: [
              {
                id: "itub4",
                product: "Ação preferencial",
                assetCode: "ITUB4",
                issuer: "Itaú Unibanco",
                institution: null,
                valueCents: "12345",
              },
            ],
          })
        : jsonResponse({ objectives: [] });
    });
    vi.stubGlobal("fetch", fetchMock);
    renderAssistant();
    await user.click(
      screen.getByRole("button", { name: "Abrir assistente da carteira" }),
    );
    await askQuestion(user, "Quais ações estão na carteira?");
    expect(
      await screen.findByText("Encontrei 1 posição(ões) em Ações e BDRs."),
    ).toBeTruthy();
    expect(
      screen.getByRole("list", { name: "Ativos encontrados na carteira" }),
    ).toBeTruthy();
    expect(screen.getByText("ITUB4").textContent).toContain(
      "Ação preferencial",
    );
    const call = fetchMock.mock.calls.find(([input]) =>
      String(input).includes("/api/portfolio/chat/query"),
    );
    expect(call?.[1]).toMatchObject({ method: "POST" });
    expect(JSON.parse(String(call?.[1]?.body))).toEqual({
      intent: "asset-list",
      assetClassId: "brazilian_equities",
    });
  });

  it("renders a list response with no position items as an empty list", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL) =>
        String(input).includes("/api/portfolio/chat/query")
          ? jsonResponse({ message: "Não há ativos para mostrar." })
          : jsonResponse({ objectives: [] }),
      ),
    );
    renderAssistant();
    await user.click(
      screen.getByRole("button", { name: "Abrir assistente da carteira" }),
    );
    await askQuestion(user, "Quais ações estão na carteira?");
    expect(await screen.findByText("Não há ativos para mostrar.")).toBeTruthy();
    expect(
      screen.queryByRole("list", { name: "Ativos encontrados na carteira" }),
    ).toBeNull();
  });

  it("sends typed ticker and class queries to the backend", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      void init;
      return String(input).includes("/api/portfolio/chat/query")
        ? jsonResponse({
            message: "O valor atual acompanhado de ITUB4 é R$ 250,00.",
          })
        : jsonResponse({ objectives: [] });
    });
    vi.stubGlobal("fetch", fetchMock);
    renderAssistant();
    await user.click(
      screen.getByRole("button", { name: "Abrir assistente da carteira" }),
    );
    const input = screen.getByRole("textbox", {
      name: "Escreva uma pergunta para o assistente",
    });
    await user.type(input, "Quanto tenho em ITUB4?");
    await user.keyboard("{Enter}");
    expect(
      await screen.findByText(/valor atual acompanhado de ITUB4/),
    ).toBeTruthy();
    const call = fetchMock.mock.calls.find(([url]) =>
      String(url).includes("/api/portfolio/chat/query"),
    );
    expect(JSON.parse(String(call?.[1]?.body))).toEqual({
      intent: "asset-value",
      query: "ITUB4",
    });
  });
  it("shows and recovers from an objectives request failure", async () => {
    const user = userEvent.setup();
    let objectivesCalls = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL) => {
        if (String(input).includes("/api/portfolio/objectives")) {
          objectivesCalls += 1;
          if (objectivesCalls < 3)
            return Promise.reject(new Error("Objetivos indisponíveis"));
          return jsonResponse({
            objectives: [
              {
                id: ownerReserveId,
                name: "Reserva de emergência",
                kind: "RESERVE",
                targetAmount: 1000,
                currentValue: 500,
                remainingAmount: 500,
              },
            ],
          });
        }
        return jsonResponse({});
      }),
    );
    renderAssistant();
    await user.click(
      screen.getByRole("button", { name: "Abrir assistente da carteira" }),
    );
    await waitFor(() => expect(objectivesCalls).toBe(1));
    await user.type(
      screen.getByRole("textbox", {
        name: "Escreva uma pergunta para o assistente",
      }),
      "Quanto tenho em reserva?",
    );
    await user.keyboard("{Enter}");

    expect(await screen.findByRole("alert")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Tentar novamente" }));

    expect(
      await screen.findByText(
        /Saldo informado para Reserva de emergência: R\$ 500,00/,
      ),
    ).toBeTruthy();
    expect(objectivesCalls).toBe(3);
  });

  it("keeps the loading animation only while the portfolio endpoint is pending", async () => {
    const user = userEvent.setup();
    let resolveQuery!: (
      response: Awaited<ReturnType<typeof jsonResponse>>,
    ) => void;
    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL) =>
        String(input).includes("/api/portfolio/chat/query")
          ? new Promise<Awaited<ReturnType<typeof jsonResponse>>>((resolve) => {
              resolveQuery = resolve;
            })
          : jsonResponse({ objectives: [] }),
      ),
    );
    renderAssistant();
    await user.click(
      screen.getByRole("button", { name: "Abrir assistente da carteira" }),
    );
    await askQuestion(user, "Quais FIIs tenho?");
    expect((await screen.findByRole("status")).textContent).toContain(
      "Conferindo sua carteira",
    );
    await act(async () =>
      resolveQuery(
        await jsonResponse({
          message: "Não encontrei posições em Fundos imobiliários (FIIs).",
          items: [],
        }),
      ),
    );
    expect(
      await screen.findByText(
        "Não encontrei posições em Fundos imobiliários (FIIs).",
      ),
    ).toBeTruthy();
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("shows a safe endpoint error and clears the loading state", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL) =>
        String(input).includes("/api/portfolio/chat/query")
          ? jsonResponse(
              { message: "Não foi possível consultar os dados da carteira." },
              false,
            )
          : jsonResponse({ objectives: [] }),
      ),
    );
    renderAssistant();
    await user.click(
      screen.getByRole("button", { name: "Abrir assistente da carteira" }),
    );
    await askQuestion(user, "Quais FIIs tenho?");
    expect(
      await screen.findByText(
        "Não foi possível consultar os dados da carteira.",
      ),
    ).toBeTruthy();
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("uses a safe fallback when the endpoint error has no usable message", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL) =>
        String(input).includes("/api/portfolio/chat/query")
          ? jsonResponse({ message: "   " }, false)
          : jsonResponse({ objectives: [] }),
      ),
    );
    renderAssistant();
    await user.click(
      screen.getByRole("button", { name: "Abrir assistente da carteira" }),
    );
    await askQuestion(user, "Quais FIIs tenho?");
    expect(
      await screen.findByText("Não foi possível consultar a carteira agora."),
    ).toBeTruthy();
  });

  it("uses a safe fallback when the portfolio query request fails", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL) =>
        String(input).includes("/api/portfolio/chat/query")
          ? Promise.reject(new Error("internal network details"))
          : jsonResponse({ objectives: [] }),
      ),
    );
    renderAssistant();
    await user.click(
      screen.getByRole("button", { name: "Abrir assistente da carteira" }),
    );
    await askQuestion(user, "Quais FIIs tenho?");
    expect(
      await screen.findByText("Não foi possível consultar a carteira agora."),
    ).toBeTruthy();
    expect(screen.queryByText("internal network details")).toBeNull();
  });

  it("lets the user choose between candidate positions returned by the backend", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL) =>
        String(input).includes("/api/portfolio/chat/query")
          ? jsonResponse({
              message: "Encontrei mais de uma posição para Ação.",
              items: [
                {
                  id: "itub3",
                  product: "Ação ordinária",
                  assetCode: "ITUB3",
                  issuer: "Itaú Unibanco",
                  institution: null,
                  valueCents: "10000",
                },
                {
                  id: "itub4",
                  product: "Ação preferencial",
                  assetCode: "ITUB4",
                  issuer: "Itaú Unibanco",
                  institution: null,
                  valueCents: "20000",
                },
              ],
            })
          : jsonResponse({ objectives: [] }),
      ),
    );
    renderAssistant();
    await user.click(
      screen.getByRole("button", { name: "Abrir assistente da carteira" }),
    );
    const input = screen.getByRole("textbox", {
      name: "Escreva uma pergunta para o assistente",
    });
    await user.type(input, "Quanto tenho em ação?");
    await user.keyboard("{Enter}");
    expect(
      await screen.findByRole("group", { name: "Escolha o ativo" }),
    ).toBeTruthy();
    await user.click(screen.getByRole("button", { name: /ITUB4/ }));
    expect(await screen.findByText(/R\$\s*200,00/)).toBeTruthy();
  });

  it("paginates candidate choices and handles a position without value or identity details", async () => {
    const user = userEvent.setup();
    const items = Array.from({ length: 9 }, (_, index) => ({
      id: `asset-${index}`,
      product: index === 8 ? "Ativo sem detalhes" : `Ação ${index}`,
      assetCode: index === 8 ? null : `ITUB${index}`,
      issuer: null,
      institution: null,
      valueCents: index === 8 ? null : "10000",
    }));
    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL) =>
        String(input).includes("/api/portfolio/chat/query")
          ? jsonResponse({ message: "Encontrei várias posições.", items })
          : jsonResponse({ objectives: [] }),
      ),
    );
    renderAssistant();
    await user.click(
      screen.getByRole("button", { name: "Abrir assistente da carteira" }),
    );
    await user.type(
      screen.getByRole("textbox", {
        name: "Escreva uma pergunta para o assistente",
      }),
      "Quanto tenho em ação?",
    );
    await user.keyboard("{Enter}");
    await user.click(
      screen.getByRole("button", { name: "Ver mais ativos (1)" }),
    );
    await user.click(
      screen.getByRole("button", { name: "Ativo sem detalhes" }),
    );
    expect(
      await screen.findByText(
        "Não há valor atual confirmado para Ativo sem detalhes.",
      ),
    ).toBeTruthy();
  });

  it("shows a candidate value when its ticker and issuer are missing", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL) =>
        String(input).includes("/api/portfolio/chat/query")
          ? jsonResponse({
              message: "Encontrei várias posições.",
              items: [
                {
                  id: "without-identity",
                  product: "Ativo sem identificação",
                  assetCode: null,
                  issuer: null,
                  institution: null,
                  valueCents: "12345",
                },
                {
                  id: "other",
                  product: "Outro ativo",
                  assetCode: "ITUB4",
                  issuer: "Itaú Unibanco",
                  institution: null,
                  valueCents: "10000",
                },
              ],
            })
          : jsonResponse({ objectives: [] }),
      ),
    );
    renderAssistant();
    await user.click(
      screen.getByRole("button", { name: "Abrir assistente da carteira" }),
    );
    await user.type(
      screen.getByRole("textbox", {
        name: "Escreva uma pergunta para o assistente",
      }),
      "Quanto tenho em ação?",
    );
    await user.keyboard("{Enter}");
    await screen.findByRole("group", { name: "Escolha o ativo" });
    await user.click(
      screen.getByRole("button", { name: "Ativo sem identificação" }),
    );
    expect(
      await screen.findByText(
        /O valor atual acompanhado de Ativo sem identificação é R\$\s*123,45/,
      ),
    ).toBeTruthy();
  });
  it("groups dynamic objective choices by stable purpose and keeps legacy objectives explicit", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn(() =>
        jsonResponse({
          objectives: [
            {
              id: ownerReserveId,
              name: "Reserva definida pelo usuário",
              kind: "RESERVE",
              purpose: null,
              targetAmount: null,
              currentValue: 500,
              remainingAmount: null,
            },
            {
              id: "personal-id",
              name: "Carro",
              kind: "CUSTOM",
              purpose: "PERSONAL_GOAL",
              targetAmount: 1000,
              currentValue: 100,
              remainingAmount: 900,
            },
            {
              id: "long-term-id",
              name: "Horizonte criado pelo usuário",
              kind: "CUSTOM",
              purpose: "LONG_TERM_INVESTMENT",
              targetAmount: null,
              currentValue: 100,
              remainingAmount: null,
            },
            {
              id: "legacy-id",
              name: "Objetivo antigo",
              kind: "CUSTOM",
              purpose: null,
              targetAmount: null,
              currentValue: 20,
              remainingAmount: null,
            },
            {
              id: "unsupported-purpose-id",
              name: "Objetivo sem categoria conhecida",
              kind: "CUSTOM",
              purpose: "FUTURE_PURPOSE",
              targetAmount: null,
              currentValue: 30,
              remainingAmount: null,
            },
          ],
        }),
      ),
    );

    renderAssistant();
    await user.click(
      screen.getByRole("button", { name: "Abrir assistente da carteira" }),
    );
    const input = screen.getByRole("textbox", {
      name: "Escreva uma pergunta para o assistente",
    });
    await user.type(input, "Quanto tenho?");
    await user.keyboard("{Enter}");

    const choices = await screen.findByRole("group", {
      name: "Escolha uma categoria e um objetivo",
    });
    expect(
      choices.querySelector('[aria-label="Reserva"]')?.textContent,
    ).toContain("Reserva definida pelo usuário");
    expect(
      choices.querySelector('[aria-label="Objetivos pessoais"]')?.textContent,
    ).toContain("Carro");
    expect(
      choices.querySelector('[aria-label="Investimentos de longo prazo"]')
        ?.textContent,
    ).toContain("Horizonte criado pelo usuário");
    expect(
      choices.querySelector('[aria-label="Objetivos legados sem categoria"]')
        ?.textContent,
    ).toContain("Objetivo antigo");
    expect(choices.textContent).not.toContain(
      "Objetivo sem categoria conhecida",
    );
    expect(choices.textContent).not.toContain("Viagem");

    await user.clear(input);
    await user.type(input, "Carro");
    await user.keyboard("{Enter}");
    expect(
      await screen.findByText(
        "Ainda não consegui identificar o que você quer consultar. Escolha uma opção ou tente perguntar de outro jeito.",
      ),
    ).toBeTruthy();
    expect(
      screen.queryByRole("group", {
        name: "Escolha uma categoria e um objetivo",
      }),
    ).toBeNull();
  });

  it("starts the guided position flow from a direct creation request", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn(() => jsonResponse({ objectives: [] })),
    );
    renderAssistant();
    await user.click(
      screen.getByRole("button", { name: "Abrir assistente da carteira" }),
    );
    const input = screen.getByRole("textbox", {
      name: "Escreva uma pergunta para o assistente",
    });
    await user.type(input, "Quero cadastrar uma posição manual");
    await user.keyboard("{Enter}");

    expect(
      await screen.findByRole("textbox", {
        name: "Resposta para o cadastro da posição",
      }),
    ).toBeTruthy();
    expect(screen.getByText("Qual é o nome do ativo ou produto?")).toBeTruthy();
  });

  it("recognizes an investment purchase in everyday wording and asks before creating a manual position", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn(() => jsonResponse({ objectives: [] }));
    vi.stubGlobal("fetch", fetchMock);
    renderAssistant();
    await user.click(
      screen.getByRole("button", { name: "Abrir assistente da carteira" }),
    );
    await user.type(
      screen.getByRole("textbox", {
        name: "Escreva uma pergunta para o assistente",
      }),
      "Acabei de comprar mil reais de CDB no Banco Inter",
    );
    await user.keyboard("{Enter}");

    expect(
      await screen.findByRole("heading", {
        name: "Confirme os dados que entendi",
      }),
    ).toBeTruthy();
    expect(screen.getByText("CDB")).toBeTruthy();
    expect(screen.getByText("Banco Inter")).toBeTruthy();
    expect(screen.getByText("Premissa informativa")).toBeTruthy();
    expect(
      screen.getByText("100% do CDI, sem cálculo de rendimento"),
    ).toBeTruthy();
    expect(screen.getByText("Renda fixa")).toBeTruthy();
    expect(screen.getByText("1.000 BRL")).toBeTruthy();
    expect(
      screen.getByText(/não lança uma compra nem uma movimentação/),
    ).toBeTruthy();
    expect(screen.getByRole("button", { name: "Sim, continuar" })).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalledWith(
      "/api/positions/manual",
      expect.anything(),
    );
  });

  it("does not start registration when the user says they did not buy an investment", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn(() => jsonResponse({ objectives: [] }));
    vi.stubGlobal("fetch", fetchMock);
    renderAssistant();
    await user.click(
      screen.getByRole("button", { name: "Abrir assistente da carteira" }),
    );

    const input = screen.getByRole("textbox", {
      name: "Escreva uma pergunta para o assistente",
    });
    await user.type(input, "Não comprei CDB");
    await user.keyboard("{Enter}");

    expect(
      await screen.findByText(/Ainda não consegui identificar/),
    ).toBeTruthy();
    expect(
      screen.queryByRole("heading", { name: "Confirme os dados que entendi" }),
    ).toBeNull();
    expect(
      screen.queryByRole("textbox", {
        name: "Resposta para o cadastro da posição",
      }),
    ).toBeNull();
    expect(fetchMock).not.toHaveBeenCalledWith(
      "/api/positions/manual",
      expect.anything(),
    );
  });

  it("asks which action to take when a purchase and consultation are mixed", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn(() => jsonResponse({ objectives: [] }));
    vi.stubGlobal("fetch", fetchMock);
    renderAssistant();
    await user.click(
      screen.getByRole("button", { name: "Abrir assistente da carteira" }),
    );

    await user.type(
      screen.getByRole("textbox", {
        name: "Escreva uma pergunta para o assistente",
      }),
      "Comprei CDB e quero ver meu patrimônio",
    );
    await user.keyboard("{Enter}");

    expect(
      await screen.findByText(
        "Entendi um possível cadastro de posição e também uma consulta. Qual dessas ações você quer fazer primeiro? Reformule a pergunta para eu continuar.",
      ),
    ).toBeTruthy();
    expect(
      screen.queryByRole("heading", { name: "Confirme os dados que entendi" }),
    ).toBeNull();
    expect(
      screen.queryByRole("textbox", {
        name: "Resposta para o cadastro da posição",
      }),
    ).toBeNull();
    expect(fetchMock).not.toHaveBeenCalledWith(
      "/api/positions/manual",
      expect.anything(),
    );
  });

  it("discards a partial position draft when the user cancels the guided flow", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn(() => jsonResponse({ objectives: [] })),
    );
    renderAssistant();
    await user.click(
      screen.getByRole("button", { name: "Abrir assistente da carteira" }),
    );
    await user.type(
      screen.getByRole("textbox", {
        name: "Escreva uma pergunta para o assistente",
      }),
      "Quero cadastrar uma posição manual",
    );
    await user.keyboard("{Enter}");
    await user.type(
      screen.getByRole("textbox", {
        name: "Resposta para o cadastro da posição",
      }),
      "Fundo para apagar",
    );
    await user.click(screen.getByRole("button", { name: "Cancelar cadastro" }));
    expect(
      screen.queryByRole("button", { name: "Cadastrar posição manual" }),
    ).toBeNull();

    await user.type(
      screen.getByRole("textbox", {
        name: "Escreva uma pergunta para o assistente",
      }),
      "Quero cadastrar uma posição manual",
    );
    await user.keyboard("{Enter}");
    expect(
      await screen.findByRole("textbox", {
        name: "Resposta para o cadastro da posição",
      }),
    ).toBeTruthy();
    expect(screen.queryByText("Fundo para apagar")).toBeNull();
  });

  it("uses a voice transcript as a new draft and appends it to an existing draft", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn(() => jsonResponse({ objectives: [] })),
    );
    renderAssistant();
    await user.click(
      screen.getByRole("button", { name: "Abrir assistente da carteira" }),
    );
    const input = screen.getByRole("textbox", {
      name: "Escreva uma pergunta para o assistente",
    });

    await user.click(screen.getByRole("button", { name: "Simular audio" }));
    expect((input as HTMLInputElement).value).toBe("texto reconhecido");

    await user.clear(input);
    await user.type(input, "  Minha pergunta  ");
    await user.click(screen.getByRole("button", { name: "Simular audio" }));
    expect((input as HTMLInputElement).value).toBe(
      "Minha pergunta texto reconhecido",
    );
  });

  it("hides the input while recording and sends the captured transcript once", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn(() => jsonResponse({ objectives: [] })),
    );
    renderAssistant();
    await user.click(
      screen.getByRole("button", { name: "Abrir assistente da carteira" }),
    );
    const input = screen.getByRole("textbox", {
      name: "Escreva uma pergunta para o assistente",
    });
    await user.type(input, "Tenho uma dúvida");
    await user.click(
      screen.getByRole("button", { name: "Simular gravação ativa" }),
    );

    expect(
      screen.queryByRole("textbox", {
        name: "Escreva uma pergunta para o assistente",
      }),
    ).toBeNull();
    const sendButton = screen.getByRole("button", { name: "Enviar mensagem" });
    expect(sendButton.hasAttribute("disabled")).toBe(false);
    await user.click(sendButton);

    expect(
      await screen.findByText("Tenho uma dúvida texto reconhecido"),
    ).toBeTruthy();
    expect(
      screen.getAllByText("Tenho uma dúvida texto reconhecido"),
    ).toHaveLength(1);
    expect(
      await screen.findByRole("textbox", {
        name: "Escreva uma pergunta para o assistente",
      }),
    ).toBeTruthy();
  });

  it("sends the existing draft when recording ends without recognized speech", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn(() => jsonResponse({ objectives: [] })),
    );
    renderAssistant();
    await user.click(
      screen.getByRole("button", { name: "Abrir assistente da carteira" }),
    );
    const input = screen.getByRole("textbox", {
      name: "Escreva uma pergunta para o assistente",
    });
    await user.type(input, "Minha pergunta existente");
    await user.click(
      screen.getByRole("button", { name: "Simular gravação sem fala" }),
    );
    await user.click(screen.getByRole("button", { name: "Enviar mensagem" }));

    expect(await screen.findByText("Minha pergunta existente")).toBeTruthy();
    expect(
      (
        screen.getByRole("textbox", {
          name: "Escreva uma pergunta para o assistente",
        }) as HTMLInputElement
      ).value,
    ).toBe("");
  });

  it("sends a voice transcript when no text draft exists", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn(() => jsonResponse({ objectives: [] })),
    );
    renderAssistant();
    await user.click(
      screen.getByRole("button", { name: "Abrir assistente da carteira" }),
    );
    await user.click(
      screen.getByRole("button", { name: "Simular gravação ativa" }),
    );
    await user.click(screen.getByRole("button", { name: "Enviar mensagem" }));

    expect(await screen.findByText("texto reconhecido")).toBeTruthy();
    expect(
      screen.getByRole("textbox", {
        name: "Escreva uma pergunta para o assistente",
      }),
    ).toBeTruthy();
  });

  it("keeps an empty draft when no speech is recognized and there is no text to send", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn(() => jsonResponse({ objectives: [] })),
    );
    renderAssistant();
    await user.click(
      screen.getByRole("button", { name: "Abrir assistente da carteira" }),
    );
    await user.click(
      screen.getByRole("button", { name: "Simular gravação sem fala" }),
    );
    await user.click(screen.getByRole("button", { name: "Enviar mensagem" }));

    expect(
      screen.getByRole("textbox", {
        name: "Escreva uma pergunta para o assistente",
      }),
    ).toBeTruthy();
    expect(screen.queryByText("texto reconhecido")).toBeNull();
  });

  it("recognizes a direct portfolio question without showing suggestions", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn(() =>
        jsonResponse({
          objectives: [],
          destinationSummary: {
            knownTotal: 63_171.81,
            missingPositionCount: 1,
            unvaluedPositionCount: 2,
            categories: [
              { key: "reserve", value: 1000, percentage: 25 },
              { key: "long_term", value: 3000, percentage: 75 },
            ],
          },
        }),
      ),
    );

    renderAssistant();
    await user.click(
      screen.getByRole("button", { name: "Abrir assistente da carteira" }),
    );
    const input = screen.getByRole("textbox", {
      name: "Escreva uma pergunta para o assistente",
    });
    await user.type(input, "Qual é o meu patrimônio hoje?");
    await user.keyboard("{Enter}");

    expect(await screen.findByText("R$ 63.171,81")).toBeTruthy();
    expect(screen.getByText(/3 posições sem valor confirmado/)).toBeTruthy();
    expect(
      screen.queryByRole("group", { name: "Perguntas rápidas" }),
    ).toBeNull();
  });

  it("renders a destination chart with the direct portfolio total answer", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn(() =>
        jsonResponse({
          objectives: [],
          destinationSummary: {
            knownTotal: 4000,
            categories: [{ key: "reserve", value: 4000, percentage: 100 }],
          },
        }),
      ),
    );
    renderAssistant();
    await user.click(
      screen.getByRole("button", { name: "Abrir assistente da carteira" }),
    );
    await user.type(
      screen.getByRole("textbox", {
        name: "Escreva uma pergunta para o assistente",
      }),
      "Qual é meu patrimônio?",
    );
    await user.keyboard("{Enter}");

    expect(
      await screen.findByRole("img", {
        name: /Gráfico de rosca do patrimônio conhecido, total R\$\s*4\.000,00, por destino/,
      }),
    ).toBeTruthy();
    expect(screen.getByText("Patrimônio conhecido")).toBeTruthy();
    expect(screen.getByText("R$ 4.000,00").className).toContain("text-primary");
    expect(
      screen.getByText("Valores acompanhados na plataforma."),
    ).toBeTruthy();
    expect(screen.queryByText(/Seu patrimônio conhecido é/)).toBeNull();
  });

  it("answers a quick portfolio-total choice when objective data has already loaded", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn(() =>
        jsonResponse({
          objectives: [],
          destinationSummary: { knownTotal: 63_171.81 },
        }),
      ),
    );

    renderAssistant();
    await user.click(
      screen.getByRole("button", { name: "Abrir assistente da carteira" }),
    );
    await revealSuggestions(user);
    await user.click(
      screen.getByRole("button", {
        name: "Quanto tenho de patrimônio conhecido?",
      }),
    );

    expect(await screen.findByText("R$ 63.171,81")).toBeTruthy();
    expect(screen.getByText("R$ 63.171,81").className).toContain(
      "text-primary",
    );
  });

  it("retries a quick portfolio-total choice when objective data has not loaded", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockImplementationOnce(() => jsonResponse({ message: "Falha" }, false))
        .mockImplementationOnce(() =>
          jsonResponse({
            objectives: [],
            destinationSummary: { knownTotal: 63_171.81 },
          }),
        ),
    );

    renderAssistant();
    await user.click(
      screen.getByRole("button", { name: "Abrir assistente da carteira" }),
    );
    await revealSuggestions(user);
    await user.click(
      screen.getByRole("button", {
        name: "Quanto tenho de patrimônio conhecido?",
      }),
    );

    expect(await screen.findByText("R$ 63.171,81")).toBeTruthy();
  });

  it("shows a short relevant suggestion list after a partially recognized question", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn(() => jsonResponse({ objectives: [] })),
    );

    renderAssistant();
    await user.click(
      screen.getByRole("button", { name: "Abrir assistente da carteira" }),
    );
    const input = screen.getByRole("textbox", {
      name: "Escreva uma pergunta para o assistente",
    });
    await user.type(input, "quanto tenho e quanto falta?");
    await user.keyboard("{Enter}");

    expect(
      await screen.findByText(
        "Posso ter entendido uma destas possibilidades. Escolha a mais próxima ou reformule sua pergunta.",
      ),
    ).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "Quanto tenho em um objetivo?" }),
    ).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "Quanto falta para minha meta?" }),
    ).toBeTruthy();
    expect(
      screen.queryByRole("link", { name: "Quero simular um plano" }),
    ).toBeNull();
  });

  it("explains when the portfolio total is missing from an incomplete response", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn(() => jsonResponse({ objectives: [], destinationSummary: null })),
    );

    renderAssistant();
    await user.click(
      screen.getByRole("button", { name: "Abrir assistente da carteira" }),
    );
    await user.type(
      screen.getByRole("textbox", {
        name: "Escreva uma pergunta para o assistente",
      }),
      "Qual é o patrimônio total da carteira?",
    );
    await user.keyboard("{Enter}");

    expect(
      await screen.findByText(
        "Não encontrei um valor de patrimônio conhecido para consultar agora.",
      ),
    ).toBeTruthy();
  });

  it("describes a single portfolio position without a confirmed value", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn(() =>
        jsonResponse({
          objectives: [],
          destinationSummary: {
            knownTotal: 63_171.81,
            missingPositionCount: 1,
            unvaluedPositionCount: 0,
          },
        }),
      ),
    );

    renderAssistant();
    await user.click(
      screen.getByRole("button", { name: "Abrir assistente da carteira" }),
    );
    await user.type(
      screen.getByRole("textbox", {
        name: "Escreva uma pergunta para o assistente",
      }),
      "Qual é o patrimônio total da carteira?",
    );
    await user.keyboard("{Enter}");

    expect(
      await screen.findByText(/1 posição sem valor confirmado/),
    ).toBeTruthy();
    expect(screen.getByText(/o total pode mudar/)).toBeTruthy();
  });

  it("ignores invalid counts when describing the known portfolio total", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn(() =>
        jsonResponse({
          objectives: [],
          destinationSummary: {
            knownTotal: 63_171.81,
            missingPositionCount: Number.POSITIVE_INFINITY,
            unvaluedPositionCount: Number.POSITIVE_INFINITY,
          },
        }),
      ),
    );

    renderAssistant();
    await user.click(
      screen.getByRole("button", { name: "Abrir assistente da carteira" }),
    );
    await user.type(
      screen.getByRole("textbox", {
        name: "Escreva uma pergunta para o assistente",
      }),
      "Qual é o patrimônio total da carteira?",
    );
    await user.keyboard("{Enter}");

    expect(await screen.findByText("R$ 63.171,81")).toBeTruthy();
    expect(screen.queryByText(/posições sem valor confirmado/)).toBeNull();
  });

  it("answers a named objective contribution question directly", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn(() =>
        jsonResponse({
          objectives: [
            {
              id: "travel",
              name: "Viagem",
              monthlyPlannedAmount: 1_250,
              missingPositionCount: 0,
              unvaluedPositionCount: 0,
            },
          ],
        }),
      ),
    );

    renderAssistant();
    await user.click(
      screen.getByRole("button", { name: "Abrir assistente da carteira" }),
    );
    await user.type(
      screen.getByRole("textbox", {
        name: "Escreva uma pergunta para o assistente",
      }),
      "Quanto planejei aportar por mês na Viagem?",
    );
    await user.keyboard("{Enter}");

    expect(
      await screen.findByText(/aporte mensal planejado de R\$ 1\.250,00/),
    ).toBeTruthy();
  });

  it("answers a category specific monthly contribution question directly", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn(() =>
        jsonResponse({
          objectives: [
            {
              id: "travel",
              name: "Viagem",
              purpose: "PERSONAL_GOAL",
              monthlyPlannedAmount: 1_250,
              missingPositionCount: 0,
              unvaluedPositionCount: 0,
            },
          ],
        }),
      ),
    );

    renderAssistant();
    await user.click(
      screen.getByRole("button", { name: "Abrir assistente da carteira" }),
    );
    await user.type(
      screen.getByRole("textbox", {
        name: "Escreva uma pergunta para o assistente",
      }),
      "Quanto planejei aportar por mes nos objetivos pessoais?",
    );
    await user.keyboard("{Enter}");

    expect(
      await screen.findByText(
        /aporte mensal planejado de R\$ 1\.250,00 para Viagem/,
      ),
    ).toBeTruthy();
  });

  it("answers monthly planned contribution questions and marks missing values as optional intentions", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn(() =>
        jsonResponse({
          objectives: [
            {
              id: "travel",
              name: "Viagem",
              targetAmount: 16_000,
              currentValue: 12_000,
              remainingAmount: 4_000,
              monthlyPlannedAmount: 1_250,
            },
            {
              id: "house",
              name: "Casa nova",
              targetAmount: 500_000,
              currentValue: 80_000,
              remainingAmount: 420_000,
              monthlyPlannedAmount: null,
            },
          ],
        }),
      ),
    );

    renderAssistant();
    await user.click(
      screen.getByRole("button", { name: "Abrir assistente da carteira" }),
    );
    await revealSuggestions(user);
    await user.click(
      screen.getByRole("button", {
        name: "Quanto planejei aportar por mês?",
      }),
    );
    await user.click(await screen.findByRole("button", { name: "Viagem" }));

    expect(
      await screen.findByText(
        /aporte mensal planejado de R\$ 1\.250,00 para Viagem/,
      ),
    ).toBeTruthy();
    expect(
      screen.getByText(/não um aporte realizado nem uma obrigação/),
    ).toBeTruthy();

    await user.click(
      screen.getByRole("button", { name: "Fazer outra pergunta" }),
    );
    await revealSuggestions(user);
    await user.click(
      screen.getByRole("button", {
        name: "Quanto planejei aportar por mês?",
      }),
    );
    await user.click(await screen.findByRole("button", { name: "Casa nova" }));

    expect(
      await screen.findByText(
        /Não há aporte mensal planejado registrado para Casa nova/,
      ),
    ).toBeTruthy();
    expect(
      screen.getByText(
        /intenção pessoal, não um aporte realizado nem uma obrigação/,
      ),
    ).toBeTruthy();
  });

  it("opens an accessible guided chat and answers from a selected objective", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn(() =>
        jsonResponse({
          objectives: [
            {
              id: "long-term",
              name: "Longo prazo",
              targetAmount: 100_000,
              currentValue: 25_500,
              remainingAmount: 74_500,
            },
          ],
        }),
      ),
    );

    renderAssistant();
    const launcher = screen.getByRole("button", {
      name: "Abrir assistente da carteira",
    });
    expect(
      launcher.querySelector('[role="img"]')?.getAttribute("data-src"),
    ).toBe("/images/investlab-assistant-robot.svg");
    await user.click(launcher);
    expect(launcher.getAttribute("aria-hidden")).toBe("true");
    expect(launcher.className).toContain("opacity-0");

    expect(
      screen.getByRole("dialog", { name: "Assistente da carteira" }),
    ).toBeTruthy();
    expect(
      screen
        .getByRole("img", { name: "Mascote do assistente" })
        .getAttribute("data-src"),
    ).toBe("/images/investlab-assistant-robot.svg");
    const conversation = screen.getByRole("log", {
      name: "Conversa com o assistente",
    });
    expect(conversation.querySelector("button")).toBeTruthy();
    expect(
      conversation.querySelector(
        '[data-src="/images/investlab-assistant-robot.svg"]',
      ),
    ).toBeTruthy();
    expect(
      screen.queryByRole("button", { name: "Cadastrar posição manual" }),
    ).toBeNull();
    expect(
      screen.getByRole("group", { name: "Sugestões para começar" }),
    ).toBeTruthy();
    expect(
      screen.getByRole("textbox", {
        name: "Escreva uma pergunta para o assistente",
      }).parentElement?.parentElement?.textContent,
    ).not.toContain("Quanto tenho em um objetivo?");
    await revealSuggestions(user);
    await user.click(
      screen.getByRole("button", { name: "Quanto tenho em um objetivo?" }),
    );
    await user.click(
      await screen.findByRole("button", { name: "Longo prazo" }),
    );

    expect(
      await screen.findByText(
        /Saldo informado para Longo prazo: R\$ 25\.500,00/,
      ),
    ).toBeTruthy();
    expect(
      screen
        .getByRole("link", { name: /Planejar esta meta/ })
        .getAttribute("href"),
    ).toBe("/planejamento?objective=long-term");
  });

  it("closes the conversation from its close button and ignores blank submissions", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn(() => jsonResponse({ objectives: [] })),
    );

    renderAssistant();
    const launcher = screen.getByRole("button", {
      name: "Abrir assistente da carteira",
    });
    await user.click(launcher);
    const input = screen.getByRole("textbox", {
      name: "Escreva uma pergunta para o assistente",
    });
    fireEvent.submit(input.closest("form")!);

    expect(screen.getByRole("log").textContent).toContain(
      "Oi! Pergunte o que você quer entender sobre sua carteira.",
    );
    expect(screen.getByRole("log").textContent).not.toContain(
      "Ainda não entendi",
    );

    await user.click(screen.getByRole("button", { name: "Fechar assistente" }));
    expect(
      screen.queryByRole("dialog", { name: "Assistente da carteira" }),
    ).toBeNull();
    expect(launcher.getAttribute("aria-hidden")).toBe("false");
    expect(launcher.className).toContain("opacity-100");
  });

  it("offers the guided choices when the first question is outside its supported topics", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn(() => jsonResponse({ objectives: [] })),
    );

    renderAssistant();
    await user.click(
      screen.getByRole("button", { name: "Abrir assistente da carteira" }),
    );
    const input = screen.getByRole("textbox", {
      name: "Escreva uma pergunta para o assistente",
    });
    await user.type(input, "Qual é o melhor investimento?");
    await user.keyboard("{Enter}");

    expect(
      await screen.findByText(
        "Ainda não consegui identificar o que você quer consultar. Escolha uma opção ou tente perguntar de outro jeito.",
      ),
    ).toBeTruthy();
    expect(screen.queryByText(/Não consegui relacionar/)).toBeNull();
    expect(
      screen.getByRole("button", { name: "Quanto tenho em um objetivo?" }),
    ).toBeTruthy();
  });

  it("shows only relevant suggestions for a mixed objective question", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn(() =>
        jsonResponse({
          objectives: [
            {
              id: "travel",
              name: "Viagem",
              targetAmount: 16_000,
              currentValue: 12_000,
              remainingAmount: 4_000,
            },
          ],
        }),
      ),
    );

    renderAssistant();
    await user.click(
      screen.getByRole("button", { name: "Abrir assistente da carteira" }),
    );
    const input = screen.getByRole("textbox", {
      name: "Escreva uma pergunta para o assistente",
    });
    await user.type(input, "quanto tenho e quanto falta para a viagem");
    await user.keyboard("{Enter}");

    expect(
      await screen.findByText(
        "Posso ter entendido uma destas possibilidades. Escolha a mais próxima ou reformule sua pergunta.",
      ),
    ).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "Quanto tenho em um objetivo?" }),
    ).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "Quanto falta para minha meta?" }),
    ).toBeTruthy();
    expect(
      screen.queryByRole("button", {
        name: "Quanto tenho de patrimônio conhecido?",
      }),
    ).toBeNull();
    expect(
      screen.queryByRole("link", { name: "Quero simular um plano" }),
    ).toBeNull();
    expect(screen.queryByText(/Saldo informado para Viagem:/)).toBeNull();
    expect(screen.queryByText(/faltam R\$/)).toBeNull();

    await user.click(
      screen.getByRole("button", { name: "Quanto falta para minha meta?" }),
    );
    await user.click(await screen.findByRole("button", { name: "Viagem" }));
    expect(await screen.findByText(/faltam R\$ 4\.000,00/)).toBeTruthy();
  });

  it("renders long messages in the message scroller with wrapping enabled", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn(() => jsonResponse({ objectives: [] })),
    );

    renderAssistant();
    await user.click(
      screen.getByRole("button", { name: "Abrir assistente da carteira" }),
    );

    const longMessage = `${"Quero entender meu patrimônio e meus objetivos. ".repeat(12)}${"semseparadores".repeat(10)}`;
    const input = screen.getByRole("textbox", {
      name: "Escreva uma pergunta para o assistente",
    });
    fireEvent.change(input, { target: { value: longMessage } });
    fireEvent.submit(input.closest("form")!);

    expect(
      screen.getByRole("log", { name: "Conversa com o assistente" }),
    ).toBeTruthy();
    expect(
      screen.getByRole("region", { name: "Conversa com o assistente" }),
    ).toBeTruthy();
    expect(screen.getByText(longMessage).className).toContain(
      "whitespace-pre-wrap",
    );
    expect(screen.getByText(longMessage).className).toContain(
      "[overflow-wrap:anywhere]",
    );
    expect(
      screen
        .getByText(longMessage)
        .closest('[data-slot="message-scroller-item"]'),
    ).toBeTruthy();
  });

  it("accepts a typed question with synonyms and answers a uniquely named objective", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn(() =>
        jsonResponse({
          objectives: [
            {
              id: "travel",
              name: "Viagem",
              targetAmount: 16_000,
              currentValue: 12_000,
              remainingAmount: 4_000,
            },
          ],
        }),
      ),
    );

    renderAssistant();
    await user.click(
      screen.getByRole("button", { name: "Abrir assistente da carteira" }),
    );
    const input = screen.getByRole("textbox", {
      name: "Escreva uma pergunta para o assistente",
    });
    const sendButton = screen.getByRole("button", { name: "Enviar mensagem" });
    expect(sendButton.hasAttribute("disabled")).toBe(true);
    await user.type(input, "QUAL SALDO conhecido da viagem?");
    expect(sendButton.hasAttribute("disabled")).toBe(false);
    await user.keyboard("{Enter}");

    expect(
      await screen.findByText(/Saldo informado para Viagem: R\$ 12\.000,00/),
    ).toBeTruthy();
    expect(
      screen.queryByRole("group", {
        name: "Escolha uma categoria e um objetivo",
      }),
    ).toBe(null);
  });

  it("resolves an explicit planning objective after the objectives query finishes", async () => {
    const user = userEvent.setup();
    let resolveRequest!: (
      response: Awaited<ReturnType<typeof jsonResponse>>,
    ) => void;
    vi.stubGlobal(
      "fetch",
      vi.fn(
        () =>
          new Promise<Awaited<ReturnType<typeof jsonResponse>>>((resolve) => {
            resolveRequest = resolve;
          }),
      ),
    );

    renderAssistant();
    await user.click(
      screen.getByRole("button", { name: "Abrir assistente da carteira" }),
    );
    const input = screen.getByRole("textbox", {
      name: "Escreva uma pergunta para o assistente",
    });
    await user.type(input, "Quero simular um plano para objetivos pessoais");
    await user.keyboard("{Enter}");

    expect(await screen.findByText("Conferindo seus objetivos")).toBeTruthy();
    expect(screen.getByRole("log").textContent).toContain(
      "Quero simular um plano para objetivos pessoais",
    );
    expect(
      screen.queryByRole("link", { name: "Abrir planejamento" }),
    ).toBeNull();

    await act(async () => {
      resolveRequest(
        await jsonResponse({
          objectives: [
            {
              id: "travel",
              kind: "PERSONAL_GOAL",
              purpose: "PERSONAL_GOAL",
              name: "Viagem",
              targetAmount: 16_000,
              currentValue: 12_000,
              remainingAmount: 4_000,
            },
          ],
        }),
      );
    });

    const planningLink = await screen.findByRole("link", {
      name: "Abrir planejamento",
    });
    expect(planningLink.getAttribute("href")).toBe(
      "/planejamento?objective=travel",
    );
    expect(screen.getByRole("log").textContent).toContain("Viagem selecionado");
  });

  it("handles a successful objectives response with no objectives array", async () => {
    const user = userEvent.setup();
    let resolveRequest!: (
      response: Awaited<ReturnType<typeof jsonResponse>>,
    ) => void;
    vi.stubGlobal(
      "fetch",
      vi.fn(
        () =>
          new Promise<Awaited<ReturnType<typeof jsonResponse>>>((resolve) => {
            resolveRequest = resolve;
          }),
      ),
    );

    renderAssistant();
    await user.click(
      screen.getByRole("button", { name: "Abrir assistente da carteira" }),
    );
    await user.type(
      screen.getByRole("textbox", {
        name: "Escreva uma pergunta para o assistente",
      }),
      "Quanto falta para minha meta?",
    );
    await user.keyboard("{Enter}");
    await act(async () => {
      resolveRequest(await jsonResponse({}));
    });

    expect(
      await screen.findByText("Você ainda não tem objetivos cadastrados."),
    ).toBeTruthy();
    expect(
      screen.getByRole("link", { name: /Ver objetivos/ }).getAttribute("href"),
    ).toBe("/carteira?panel=objectives");
  });

  it("preserves a pending planning request through a load error and retry", async () => {
    const user = userEvent.setup();
    let rejectRequest!: (
      response: Awaited<ReturnType<typeof jsonResponse>>,
    ) => void;
    const fetchMock = vi
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise<Awaited<ReturnType<typeof jsonResponse>>>((resolve) => {
            rejectRequest = resolve;
          }),
      )
      .mockImplementationOnce(() =>
        jsonResponse({
          objectives: [
            {
              id: "travel",
              kind: "PERSONAL_GOAL",
              purpose: "PERSONAL_GOAL",
              name: "Viagem",
              targetAmount: 16_000,
              currentValue: 12_000,
              remainingAmount: 4_000,
            },
          ],
        }),
      );
    vi.stubGlobal("fetch", fetchMock);

    renderAssistant();
    await user.click(
      screen.getByRole("button", { name: "Abrir assistente da carteira" }),
    );
    await user.type(
      screen.getByRole("textbox", {
        name: "Escreva uma pergunta para o assistente",
      }),
      "Planejar Viagem",
    );
    await user.keyboard("{Enter}");
    await act(async () => {
      rejectRequest(await jsonResponse({ message: "Falha" }, false));
    });

    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(screen.getByRole("log").textContent).toContain("Planejar Viagem");
    await user.click(screen.getByRole("button", { name: "Tentar novamente" }));

    expect(
      await screen.findByRole("link", { name: "Abrir planejamento" }),
    ).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("answers typed gap questions from the saved value and asks for a missing balance", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn(() =>
        jsonResponse({
          objectives: [
            {
              id: "travel",
              name: "Viagem",
              targetAmount: 16_000,
              currentValue: 12_000,
              remainingAmount: 4_000,
            },
            {
              id: "house",
              name: "Casa nova",
              targetAmount: 500_000,
              currentValue: null,
              remainingAmount: null,
            },
          ],
        }),
      ),
    );

    renderAssistant();
    await user.click(
      screen.getByRole("button", { name: "Abrir assistente da carteira" }),
    );
    const input = screen.getByRole("textbox", {
      name: "Escreva uma pergunta para o assistente",
    });
    await user.type(input, "Falta quanto?");
    await user.keyboard("{Enter}");
    await user.click(await screen.findByRole("button", { name: "Viagem" }));
    expect(
      await screen.findByText(/faltam R\$ 4\.000,00 para a meta/),
    ).toBeTruthy();
    expect(screen.queryByText(/posição.*sem valor confirmado/)).toBeNull();

    await user.type(input, "Quanto falta?");
    await user.keyboard("{Enter}");
    await user.click(await screen.findByRole("button", { name: "Casa nova" }));
    expect(
      await screen.findByText(
        /Ainda não consigo calcular quanto falta para Casa nova/,
      ),
    ).toBeTruthy();
    expect(screen.getByText(/Informe o saldo na Carteira\.$/)).toBeTruthy();
  });

  it("asks the user to choose when the objective is not explicit and keeps quick options after unknown text", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn(() =>
        jsonResponse({
          objectives: [
            {
              id: "travel",
              name: "Viagem",
              targetAmount: 16_000,
              currentValue: 12_000,
              remainingAmount: 4_000,
            },
            {
              id: "house",
              name: "Casa nova",
              targetAmount: 500_000,
              currentValue: 80_000,
              remainingAmount: 420_000,
            },
          ],
        }),
      ),
    );

    renderAssistant();
    await user.click(
      screen.getByRole("button", { name: "Abrir assistente da carteira" }),
    );
    const input = screen.getByRole("textbox", {
      name: "Escreva uma pergunta para o assistente",
    });
    await user.type(input, "Quanto falta para minha meta?");
    await user.keyboard("{Enter}");

    const objectiveChoices = await screen.findByRole("group", {
      name: "Escolha uma categoria e um objetivo",
    });
    expect(objectiveChoices.closest('[role="log"]')).toBeTruthy();
    expect(await screen.findByRole("button", { name: "Viagem" })).toBeTruthy();

    await user.type(input, "Quanto falta para Viagem e Casa nova?");
    await user.keyboard("{Enter}");
    expect(
      await screen.findAllByText("Qual objetivo você quer consultar?"),
    ).toHaveLength(2);
    expect(
      screen.getByRole("group", {
        name: "Escolha uma categoria e um objetivo",
      }),
    ).toBeTruthy();

    await user.clear(input);
    await user.type(input, "qual é o melhor investimento?");
    await user.keyboard("{Enter}");

    expect(
      await screen.findByText(
        "Ainda não consegui identificar o que você quer consultar. Escolha uma opção ou tente perguntar de outro jeito.",
      ),
    ).toBeTruthy();
    const quickPrompt = screen.getByRole("button", {
      name: "Quanto tenho em um objetivo?",
    });
    expect(quickPrompt.closest('[role="log"]')).toBeTruthy();
    expect(
      screen.getByRole("link", { name: "Quero simular um plano" }),
    ).toBeTruthy();
  });

  it("opens planning with a recognized objective", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn(() =>
        jsonResponse({
          objectives: [
            {
              id: "travel trip",
              purpose: "PERSONAL_GOAL",
              name: "Viagem",
              targetAmount: 16_000,
              currentValue: 12_000,
              remainingAmount: 4_000,
            },
          ],
        }),
      ),
    );

    renderAssistant();
    await user.click(
      screen.getByRole("button", { name: "Abrir assistente da carteira" }),
    );
    await user.type(
      screen.getByRole("textbox", {
        name: "Escreva uma pergunta para o assistente",
      }),
      "Quero simular um plano para objetivos pessoais",
    );
    await user.keyboard("{Enter}");

    expect(
      await screen.findByRole("link", { name: /Abrir planejamento/ }),
    ).toBeTruthy();
    expect(
      screen
        .getByRole("link", { name: /Abrir planejamento/ })
        .getAttribute("href"),
    ).toBe("/planejamento?objective=travel%20trip");
  });

  it("opens general planning when a planning request has no objective name", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn(() => jsonResponse({ objectives: [] })),
    );

    renderAssistant();
    await user.click(
      screen.getByRole("button", { name: "Abrir assistente da carteira" }),
    );
    await user.type(
      screen.getByRole("textbox", {
        name: "Escreva uma pergunta para o assistente",
      }),
      "Quero simular um plano",
    );
    await user.keyboard("{Enter}");

    expect(
      await screen.findByText(
        "Posso abrir o planejamento para você explorar um cenário.",
      ),
    ).toBeTruthy();
    expect(
      screen
        .getByRole("link", { name: "Abrir planejamento" })
        .getAttribute("href"),
    ).toBe("/planejamento");
  });

  it("recognizes conversational balance questions for travel and reserve objectives", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn(() =>
        jsonResponse({
          objectives: [
            {
              id: "00000000-0000-4000-8000-000000000010",
              kind: "RESERVE",
              name: "Reserva de emergência",
              targetAmount: 30_000,
              currentValue: 12_000,
              remainingAmount: 18_000,
            },
            {
              id: "travel",
              kind: "PERSONAL_GOAL",
              purpose: "PERSONAL_GOAL",
              name: "Viagem",
              targetAmount: 16_000,
              currentValue: 9_000,
              remainingAmount: 7_000,
            },
            {
              id: "long-term",
              kind: "CUSTOM",
              purpose: "LONG_TERM_INVESTMENT",
              name: "Longo prazo",
              targetAmount: 50_000,
              currentValue: 8_000,
              remainingAmount: 42_000,
            },
          ],
        }),
      ),
    );

    renderAssistant();
    await user.click(
      screen.getByRole("button", { name: "Abrir assistente da carteira" }),
    );
    const input = screen.getByRole("textbox", {
      name: "Escreva uma pergunta para o assistente",
    });

    await user.type(input, "Quanto de viagem?");
    await user.keyboard("{Enter}");
    expect(
      await screen.findByText(/Saldo informado para Viagem: R\$ 9\.000,00/),
    ).toBeTruthy();

    await user.type(input, "Quanto de reserva?");
    await user.keyboard("{Enter}");
    expect(
      await screen.findByText(
        /Saldo informado para Reserva de emergência: R\$ 12\.000,00/,
      ),
    ).toBeTruthy();
    await user.type(input, "Quanto de longo prazo?");
    await user.keyboard("{Enter}");
    expect(
      await screen.findByText(
        /Saldo informado para Longo prazo: R\$ 8\.000,00/,
      ),
    ).toBeTruthy();
  });

  it("keeps the reserve available for balance and gap questions but never links it as a planning objective", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn(() =>
        jsonResponse({
          objectives: [
            {
              id: "00000000-0000-4000-8000-000000000010",
              kind: "RESERVE",
              name: "Reserva de emergência",
              targetAmount: 30_000,
              currentValue: 12_000,
              remainingAmount: 18_000,
            },
            {
              id: "travel",
              kind: "PERSONAL_GOAL",
              name: "Viagem",
              targetAmount: 16_000,
              currentValue: 12_000,
              remainingAmount: 4_000,
            },
          ],
        }),
      ),
    );

    renderAssistant();
    await user.click(
      screen.getByRole("button", { name: "Abrir assistente da carteira" }),
    );
    const input = screen.getByRole("textbox", {
      name: "Escreva uma pergunta para o assistente",
    });
    await user.type(input, "Quero simular um plano para reserva de emergência");
    await user.keyboard("{Enter}");

    expect(
      await screen.findByText(
        /A reserva não pode ser simulada como objetivo individual/,
      ),
    ).toBeTruthy();
    expect(
      screen
        .getByRole("link", { name: "Abrir planejamento" })
        .getAttribute("href"),
    ).toBe("/planejamento");
    expect(
      screen.queryByRole("link", { name: "Planejar esta meta" }),
    ).toBeNull();

    await user.type(input, "Quanto falta para reserva de emergência?");
    await user.keyboard("{Enter}");
    expect(
      await screen.findByText(/faltam R\$ 18\.000,00 para a meta/),
    ).toBeTruthy();
    expect(
      screen.queryByRole("link", { name: "Planejar esta meta" }),
    ).toBeNull();
    expect(
      screen.getByRole("button", { name: "Fazer outra pergunta" }),
    ).toBeTruthy();

    await user.type(input, "Qual o valor da reserva de emergencia?");
    await user.keyboard("{Enter}");
    expect(
      await screen.findByText(
        /Saldo informado para Reserva de emergência: R\$ 12\.000,00/,
      ),
    ).toBeTruthy();

    await user.type(
      input,
      "Quero simular um plano para reserva de emergência e Viagem",
    );
    await user.keyboard("{Enter}");
    expect(
      await screen.findByText("Qual objetivo você quer planejar?"),
    ).toBeTruthy();
    expect(screen.getByRole("button", { name: "Viagem" })).toBeTruthy();
    expect(
      screen.queryByRole("button", { name: "Reserva de emergência" }),
    ).toBeNull();
    await user.click(screen.getByRole("button", { name: "Viagem" }));
    expect(
      screen
        .getByRole("link", { name: "Abrir planejamento" })
        .getAttribute("href"),
    ).toBe("/planejamento?objective=travel");
  }, 15_000);

  it("offers total planning when ambiguous matches contain no individually plannable objectives", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn(() =>
        jsonResponse({
          objectives: [
            {
              id: "00000000-0000-4000-8000-000000000010",
              kind: "RESERVE",
              name: "Reserva",
              targetAmount: 30_000,
              currentValue: 12_000,
              remainingAmount: 18_000,
            },
            {
              id: "other-reserve",
              kind: "RESERVE",
              name: "Fundo de emergência",
              targetAmount: 40_000,
              currentValue: 12_000,
              remainingAmount: 28_000,
            },
          ],
        }),
      ),
    );

    renderAssistant();
    await user.click(
      screen.getByRole("button", { name: "Abrir assistente da carteira" }),
    );
    await user.type(
      await screen.findByRole("textbox", {
        name: "Escreva uma pergunta para o assistente",
      }),
      "Quero simular Reserva e Fundo de emergência",
    );
    await user.keyboard("{Enter}");

    expect(
      await screen.findByText(
        /Não há objetivos disponíveis para esse planejamento/,
      ),
    ).toBeTruthy();
    expect(
      screen
        .getByRole("link", { name: /Planejar patrimônio total/ })
        .getAttribute("href"),
    ).toBe("/planejamento");
    expect(screen.queryByRole("button", { name: "Reserva" })).toBeNull();
  }, 15_000);

  it("shows a loading status while objective data is pending", async () => {
    const user = userEvent.setup();
    let resolveRequest!: (
      response: Awaited<ReturnType<typeof jsonResponse>>,
    ) => void;
    vi.stubGlobal(
      "fetch",
      vi.fn(
        () =>
          new Promise<Awaited<ReturnType<typeof jsonResponse>>>((resolve) => {
            resolveRequest = resolve;
          }),
      ),
    );

    renderAssistant();
    await user.click(
      screen.getByRole("button", { name: "Abrir assistente da carteira" }),
    );
    await revealSuggestions(user);
    await user.click(
      screen.getByRole("button", { name: "Quanto tenho em um objetivo?" }),
    );
    expect(await screen.findByText("Conferindo seus objetivos")).toBeTruthy();

    await act(async () => {
      resolveRequest(
        await jsonResponse({
          objectives: [
            {
              id: "travel",
              name: "Viagem",
              targetAmount: 16_000,
              currentValue: 12_000,
              remainingAmount: 4_000,
            },
          ],
        }),
      );
    });

    expect(await screen.findByRole("button", { name: "Viagem" })).toBeTruthy();
  });

  it("allows retrying when objectives cannot load", async () => {
    const user = userEvent.setup();
    const fetchMock = vi
      .fn()
      .mockImplementationOnce(() => jsonResponse({ message: "Falha" }, false))
      .mockImplementationOnce(() =>
        jsonResponse({
          objectives: [
            {
              id: "travel",
              name: "Viagem",
              targetAmount: 16_000,
              currentValue: 12_000,
              remainingAmount: 4_000,
            },
          ],
        }),
      );
    vi.stubGlobal("fetch", fetchMock);

    renderAssistant();
    await user.click(
      screen.getByRole("button", { name: "Abrir assistente da carteira" }),
    );
    await revealSuggestions(user);
    await user.click(
      screen.getByRole("button", { name: "Quanto falta para minha meta?" }),
    );
    expect(await screen.findByRole("alert")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Tentar novamente" }));
    await user.click(await screen.findByRole("button", { name: "Viagem" }));

    expect(
      await screen.findByText(
        /faltam R\$ 4\.000,00 para a meta de R\$ 16\.000,00/,
      ),
    ).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("explains when the requested objective value is incomplete", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn(() =>
        jsonResponse({
          objectives: [
            {
              id: "travel",
              name: "Viagem",
              targetAmount: 16_000,
              currentValue: 12_000,
              remainingAmount: null,
            },
          ],
        }),
      ),
    );

    renderAssistant();
    await user.click(
      screen.getByRole("button", { name: "Abrir assistente da carteira" }),
    );
    await revealSuggestions(user);
    await user.click(
      screen.getByRole("button", { name: "Quanto falta para minha meta?" }),
    );
    await user.click(await screen.findByRole("button", { name: "Viagem" }));

    await waitFor(() => {
      expect(
        screen.getByText(/não consigo calcular quanto falta para Viagem/),
      ).toBeTruthy();
    });
    expect(screen.getByText(/Saldo informado: R\$ 12\.000,00/)).toBeTruthy();
  });

  it("offers a route to configure objectives when there are none", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn(() => jsonResponse({ objectives: [] })),
    );

    renderAssistant();
    await user.click(
      screen.getByRole("button", { name: "Abrir assistente da carteira" }),
    );
    await revealSuggestions(user);
    await user.click(
      screen.getByRole("button", { name: "Quanto tenho em um objetivo?" }),
    );

    expect(
      await screen.findByText("Você ainda não tem objetivos cadastrados."),
    ).toBeTruthy();
    expect(
      screen.getByRole("link", { name: /Ver objetivos/ }).getAttribute("href"),
    ).toBe("/carteira?panel=objectives");
  });

  it("distinguishes missing values, missing targets, and an already reached goal", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn(() =>
        jsonResponse({
          objectives: [
            {
              id: "missing-value",
              name: "Sem saldo",
              targetAmount: null,
              currentValue: null,
              remainingAmount: null,
            },
            {
              id: "incomplete-value",
              name: "Parcial",
              targetAmount: null,
              balanceTracking: {
                observedAmountCents: "50000",
                observedOn: "2026-12-01",
              },
              currentValue: 500,
              remainingAmount: null,
            },
            {
              id: "reached",
              name: "Reserva",
              targetAmount: 1_000,
              currentValue: 1_000,
              remainingAmount: 0,
            },
          ],
        }),
      ),
    );

    renderAssistant();
    await user.click(
      screen.getByRole("button", { name: "Abrir assistente da carteira" }),
    );
    await revealSuggestions(user);
    await user.click(
      screen.getByRole("button", { name: "Quanto tenho em um objetivo?" }),
    );
    await user.click(await screen.findByRole("button", { name: "Sem saldo" }));
    expect(
      await screen.findByText(/Não há saldo informado para Sem saldo/),
    ).toBeTruthy();

    await user.click(
      screen.getByRole("button", { name: "Fazer outra pergunta" }),
    );
    await revealSuggestions(user);
    await user.click(
      screen.getByRole("button", { name: "Quanto tenho em um objetivo?" }),
    );
    await user.click(await screen.findByRole("button", { name: "Parcial" }));
    expect(
      await screen.findByText(
        /Saldo informado para Parcial: R\$ 500,00 em 01\/12\/2026/,
      ),
    ).toBeTruthy();
    expect(screen.queryByText(/posição.*sem valor confirmado/)).toBeNull();

    await user.click(
      screen.getByRole("button", { name: "Fazer outra pergunta" }),
    );
    await revealSuggestions(user);
    await user.click(
      screen.getByRole("button", { name: "Quanto falta para minha meta?" }),
    );
    await user.click(await screen.findByRole("button", { name: "Sem saldo" }));
    expect(
      await screen.findByText(/Sem saldo ainda não tem uma meta definida/),
    ).toBeTruthy();

    await user.click(
      screen.getByRole("button", { name: "Fazer outra pergunta" }),
    );
    await revealSuggestions(user);
    await user.click(
      screen.getByRole("button", { name: "Quanto falta para minha meta?" }),
    );
    await user.click(await screen.findByRole("button", { name: "Reserva" }));
    expect(
      await screen.findByText(/Reserva já atingiu a meta de R\$ 1\.000,00/),
    ).toBeTruthy();
  }, 15_000);
});

it("repeats one temporary read without duplicating the question", async () => {
  const user = userEvent.setup();
  const reads = vi
    .fn()
    .mockResolvedValueOnce({
      ok: false,
      status: 503,
      json: async () => ({ message: "Falha temporária" }),
    })
    .mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({ message: "Consulta recuperada", items: [] }),
    });
  vi.stubGlobal(
    "fetch",
    vi.fn((input: RequestInfo | URL, init?: RequestInit) =>
      String(input).includes("/api/portfolio/chat/query")
        ? reads(init)
        : jsonResponse({ objectives: [] }),
    ),
  );
  renderAssistant();
  await user.click(
    screen.getByRole("button", { name: "Abrir assistente da carteira" }),
  );
  await askQuestion(user, "Quais ações estão na carteira?");
  const retry = await screen.findByRole("button", { name: "Tentar novamente" });
  act(() => {
    fireEvent.click(retry);
    fireEvent.click(retry);
  });
  expect(await screen.findByText("Consulta recuperada")).toBeTruthy();
  expect(reads).toHaveBeenCalledTimes(2);
  expect(reads.mock.calls[0][0].body).toBe(reads.mock.calls[1][0].body);
  expect(screen.getAllByText("Quais ações estão na carteira?")).toHaveLength(1);
  expect(screen.queryByRole("button", { name: "Tentar novamente" })).toBeNull();
});

it("does not offer a retry for a rate limited read", async () => {
  const user = userEvent.setup();
  vi.stubGlobal(
    "fetch",
    vi.fn((input: RequestInfo | URL) =>
      String(input).includes("/api/portfolio/chat/query")
        ? Promise.resolve({
            ok: false,
            status: 429,
            json: async () => ({ message: "Aguarde o limite de consulta" }),
          })
        : jsonResponse({ objectives: [] }),
    ),
  );
  renderAssistant();
  await user.click(
    screen.getByRole("button", { name: "Abrir assistente da carteira" }),
  );
  await askQuestion(user, "Quais ações estão na carteira?");
  expect(await screen.findByText("Aguarde o limite de consulta")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Tentar novamente" })).toBeNull();
});

it.each([true, false])(
  "aborts a pending read on close and discards late replies (success: %s)",
  async (success) => {
    const user = userEvent.setup();
    let finish!: () => void;
    const reads = vi.fn(
      (_init?: RequestInit) =>
        new Promise<Awaited<ReturnType<typeof jsonResponse>>>(
          (resolve, reject) => {
            finish = () => {
              if (success)
                void jsonResponse({
                  message: "Resposta da conversa anterior",
                }).then(resolve);
              else reject(new Error("consulta interrompida"));
            };
          },
        ),
    );
    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL, init?: RequestInit) =>
        String(input).includes("/api/portfolio/chat/query")
          ? reads(init)
          : jsonResponse({ objectives: [] }),
      ),
    );
    renderAssistant();
    await user.click(
      screen.getByRole("button", { name: "Abrir assistente da carteira" }),
    );
    await askQuestion(user, "Quais ações estão na carteira?");
    await waitFor(() => expect(reads).toHaveBeenCalledTimes(1));
    const sign = reads.mock.calls[0][0]?.signal;
    await user.click(screen.getByRole("button", { name: "Fechar assistente" }));
    expect(sign?.aborted).toBe(true);
    await user.click(
      screen.getByRole("button", { name: "Abrir assistente da carteira" }),
    );
    await act(async () => {
      finish();
    });
    expect(screen.queryByText("Resposta da conversa anterior")).toBeNull();
  },
);

it("offers recovery when a read has an invalid success reply", async () => {
  const user = userEvent.setup();
  vi.stubGlobal(
    "fetch",
    vi.fn((input: RequestInfo | URL) =>
      String(input).includes("/api/portfolio/chat/query")
        ? Promise.resolve({
            ok: true,
            status: 200,
            json: async () => {
              throw new Error("resposta inválida");
            },
          })
        : jsonResponse({ objectives: [] }),
    ),
  );
  renderAssistant();
  await user.click(
    screen.getByRole("button", { name: "Abrir assistente da carteira" }),
  );
  await askQuestion(user, "Quais ações estão na carteira?");
  expect(
    await screen.findByRole("button", { name: "Tentar novamente" }),
  ).toBeTruthy();
});
