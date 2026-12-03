import { describe, expect, it } from "vitest";

import { parsePortfolioChatReserveCdiReply } from "../../src/lib/portfolio-chat-reserve-cdi-reply";

describe("parsePortfolioChatReserveCdiReply", () => {
  it.each([
    ["E se render a 100% do CDI?", 100],
    ["  rende 105,25% do CDI.  ", 105.25],
    ["A 110%?", 110],
    ["É 98% do CDI", 98],
    ["E se pagar 96 % CDI por dia útil?", 96],
    ["Pode simular com 100.5% do CDI, por favor?", 100.5],
    ["100%", 100],
  ])("reads the CDI clarification %s", (reply, percentage) => {
    expect(parsePortfolioChatReserveCdiReply(reply)).toEqual({ percentage });
  });

  it.each([
    "Qual a taxa do CDI hoje?",
    "Estou 100% investido em PETR4",
    "Quero comprar CDB de 100% do CDI",
    "E se render 100% do CDI ou 110%?",
    "E se render 100% do CDI? Quanto eu gastei?",
    "E se for por mês?",
    "Zero",
  ])("rejects a different or ambiguous request: %s", (reply) => {
    expect(parsePortfolioChatReserveCdiReply(reply)).toBeNull();
  });

  it.each(["0% do CDI", "1001% do CDI"])(
    "distinguishes invalid CDI clarification %s",
    (reply) => {
      expect(parsePortfolioChatReserveCdiReply(reply)).toEqual({
        percentage: undefined,
      });
    },
  );
});
