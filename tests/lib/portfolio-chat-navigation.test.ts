import { describe, expect, it } from "vitest";
import { resolvePortfolioChatNavigation } from "@/lib/portfolio-chat-navigation";

describe("resolvePortfolioChatNavigation", () => {
  it.each([
    [
      "aonde eu vejo a reserva?",
      "/carteira?panel=objectives&objective=reserve",
    ],
    [
      "Onde é que eu encontro a minha reserva de emergência no InvestLab?",
      "/carteira?panel=objectives&objective=reserve",
    ],
    ["Em qual aba vejo meus ativos?", "/carteira?view=positions"],
    ["ONDE FICAM AS POSIÇÕES NA CARTEIRA?", "/carteira?view=positions"],
    ["Como posso acessar minha carteira de investimentos?", "/carteira"],
    ["Onde vejo os investimentos?", "/carteira"],
    ["Onde estão minhas metas financeiras?", "/carteira?panel=objectives"],
    ["Onde acesso o extrato da B3?", "/carteira?view=movements"],
    ["Como abrir movimentações da carteira?", "/carteira?view=movements"],
    ["Onde consigo ver os lançamentos financeiros?", "/financas"],
    ["Onde vejo o extrato bancário?", "/financas"],
  ])("maps %s to an existing route", (question, href) => {
    expect(
      resolvePortfolioChatNavigation(question)?.links.map((link) => link.href),
    ).toEqual([href]);
  });

  it("offers both appropriate screens for an unspecified statement", () => {
    expect(
      resolvePortfolioChatNavigation("Onde está o extrato?")?.links.map(
        (link) => link.href,
      ),
    ).toEqual(["/carteira?view=movements", "/financas"]);
  });

  it.each([
    "Quanto tenho na minha reserva?",
    "Onde vejo quanto tenho na reserva?",
    "Qual foi o rendimento da reserva em maio?",
    "Quais ativos estão na carteira?",
    "Quero cadastrar uma posição",
    "Onde vejo meu extrato do Inter de 2024?",
    "Onde vejo a reserva de oportunidade?",
    "Onde vejo a política de privacidade?",
  ])("does not offer a location shortcut for %s", (question) => {
    expect(resolvePortfolioChatNavigation(question)).toBeUndefined();
  });
});
