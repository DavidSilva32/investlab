import { describe, expect, it } from "vitest";
import { resolvePortfolioChatLeftover } from "@/lib/portfolio-chat-leftover";

const now = new Date("2026-12-15T15:00:00Z");
const resolve = (message: string) =>
  resolvePortfolioChatLeftover(message, null, now);

describe("distinções de quanto sobrou", () => {
  it.each([
    ["Quanto sobrou?", undefined, undefined],
    ["Quanto que me sobrou em novembro?", "2026-11", undefined],
    ["Me fala quanto restou no Nubank mês passado.", "2026-11", "nubank"],
    [
      "Quanto que sobrou na conta da Empresa em novembro?",
      "2026-11",
      "empresa",
    ],
    ["Qual a sobra na minha conta?", undefined, "conta mencionada"],
    ["Quanto ficou de sobra na conta Itaú?", undefined, "itau"],
  ])("não supõe um sentido para %s", (message, month, accountScope) => {
    expect(resolve(message)).toEqual({
      view: undefined,
      month,
      accountScope,
      unsupportedPeriod: false,
    });
  });

  it.each([
    ["Qual foi o resultado registrado em outubro?", "recorded", "2026-10"],
    [
      "Quanto foi que sobrou de entradas menos saídas registradas?",
      "recorded",
      undefined,
    ],
    ["Qual é o saldo da conta em novembro?", "bank-balance", "2026-11"],
    ["Quanto eu tenho disponível na minha conta?", "bank-balance", undefined],
    ["Quanto vai sobrar mês que vem?", "projected", "2027-01"],
    ["Qual a sobra prevista no próximo mês?", "projected", "2027-01"],
    ["Quanto sobrou pra investir?", "projected", undefined],
    ["Quanto eu posso aportar?", "projected", undefined],
    ["Qual o saldo bancário e a sobra projetada?", undefined, undefined],
  ])("identifica o sentido de %s", (message, view, month) => {
    expect(resolve(message)).toMatchObject({
      view,
      month,
      unsupportedPeriod: false,
    });
  });

  it("mantém período e conta até que o usuário troque cada detalhe", () => {
    const prior = { month: "2026-10", accountScope: "nubank" };
    expect(resolvePortfolioChatLeftover("2", prior, now)).toMatchObject({
      ...prior,
      view: "bank-balance",
    });
    const recorded = { ...prior, view: "recorded" as const };
    expect(
      resolvePortfolioChatLeftover("E no passado?", recorded, now),
    ).toMatchObject({
      ...recorded,
      month: "2026-09",
    });
    expect(
      resolvePortfolioChatLeftover("E no retrasado?", recorded, now),
    ).toMatchObject({
      ...recorded,
      month: "2026-08",
    });
    expect(
      resolvePortfolioChatLeftover("E em novembro?", recorded, now),
    ).toMatchObject({
      ...recorded,
      month: "2026-11",
    });
    expect(
      resolvePortfolioChatLeftover("E no Itaú?", recorded, now),
    ).toMatchObject({
      ...recorded,
      accountScope: "itau",
    });
    expect(
      resolvePortfolioChatLeftover("No geral", recorded, now),
    ).toMatchObject({
      ...recorded,
      accountScope: undefined,
    });
    expect(resolvePortfolioChatLeftover("opção 3", prior, now)).toMatchObject({
      ...prior,
      view: "projected",
    });
    expect(
      resolvePortfolioChatLeftover("O que entrou e saiu", prior, now),
    ).toMatchObject({
      ...prior,
      view: "recorded",
    });
  });

  it.each([
    ["Quanto sobrou ontem?", true],
    ["Quanto sobrou em agosto e setembro?", true],
    ["Qual o saldo bancário hoje?", false],
  ])("não apresenta um mês errado para %s", (message, unsupportedPeriod) => {
    expect(resolve(message)).toMatchObject({ unsupportedPeriod });
  });

  it.each([
    "Na carteira quanto resta pro objetivo?",
    "Sobrou dinheiro.",
    "Quais os riscos para investir?",
    "Quais as tarefas até o fim do mês?",
    "Quanto gastei em novembro?",
    "3",
  ])("não sequestra outros tópicos: %s", (message) => {
    expect(resolve(message)).toBeNull();
  });
});
