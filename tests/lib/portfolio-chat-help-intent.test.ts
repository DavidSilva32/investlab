import { describe, expect, it } from "vitest";
import { isPortfolioChatHelpIntent } from "@/lib/portfolio-chat-help-intent";

describe("portfolio chat product help", () => {
  it.each([
    "Quero falar com o suporte.",
    "Como posso entrar em contato com a equipe do InvestLab?",
    "Qual é o WhatsApp do suporte?",
    "Quero relatar um bug no app: não abre.",
    "Por favor, gostaria de sugerir uma melhoria.",
    "Como faço para enviar uma sugestão para o InvestLab?",
    "Quero dar um feedback!",
    "Como relato um erro?",
    "Qual é o canal de suporte?",
  ])("handles explicit product help: %s", (text) => {
    expect(isPortfolioChatHelpIntent(text)).toBe(true);
  });

  it.each([
    "Me ajuda a montar minha reserva?",
    "Qual é o suporte da ação PETR4?",
    "Falar com o suporte do meu banco",
    "Erro no cálculo do CDB?",
    "Quero sugerir uma melhoria na alocação da carteira",
    "Como relatar um problema com meu CDB?",
  ])("keeps unrelated and financial requests in the Assistant: %s", (text) => {
    expect(isPortfolioChatHelpIntent(text)).toBe(false);
  });
});
