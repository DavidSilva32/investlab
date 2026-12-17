import { afterEach, describe, expect, it, vi } from "vitest";
import { resolvePortfolioChatInsight } from "@/lib/portfolio-chat-insight";

afterEach(() => vi.useRealTimers());

describe("resolvePortfolioChatInsight", () => {
  it.each([
    "Como está minha reserva?",
    "Quanto falta para atingir a meta da reserva?",
    "Qual é o progresso da reserva de emergência?",
    "Quantos meses minha reserva cobre?",
    "Por quantos meses a reserva dura?",
    "A reserva já atingiu a meta?",
  ])("recognizes reserve status in %s", (message) => {
    expect(resolvePortfolioChatInsight(message)).toMatchObject({
      match: { intent: "reserve-status" },
    });
  });

  it.each([
    ["Resumo financeiro deste mês", "2026-12"],
    ["Resumo do mês passado", "2026-11"],
    ["Como foram as minhas finanças em novembro de 2025?", "2025-11"],
    ["Quanto eu recebi e gastei no mês passado?", "2026-11"],
    ["Resumo financeiro 2026-05", "2026-05"],
    ["Resumo financeiro", undefined],
  ])("recognizes the month in %s", (message, month) => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-17T12:00:00Z"));
    expect(resolvePortfolioChatInsight(message)).toMatchObject({
      match: { intent: "finance-summary", month },
    });
  });

  it.each([
    "Resumo financeiro de novembro e dezembro",
    "Resumo financeiro do Nubank",
    "Resumo financeiro 2026-13",
  ])("asks rather than assuming a month or bank in %s", (message) => {
    expect(resolvePortfolioChatInsight(message)).toMatchObject({
      clarification: expect.stringContaining("um mês por vez"),
    });
  });

  it.each([
    "Onde eu vejo a reserva?",
    "Quanto rende a reserva?",
    "Quanto falta para reserva de emergência?",
    "Quanto falta para minha reserva de oportunidade?",
    "Quanto tenho no banco?",
    "Quero registrar uma despesa",
  ])("leaves existing and unsupported questions alone: %s", (message) => {
    expect(resolvePortfolioChatInsight(message)).toBeUndefined();
  });
});
