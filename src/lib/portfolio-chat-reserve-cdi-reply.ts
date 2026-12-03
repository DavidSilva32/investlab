import { parsePortfolioChatCdiPercentage } from "./portfolio-chat-intent";

const CDI_REPLY =
  /^(?:(?:mas\s+)?e\s+)?(?:(?:se\s+)?(?:render?|rendimento|pagar?|for|estiver)\s+(?:(?:a|de|em)\s+)?|(?:pode\s+)?(?:simular|calcular|usar|considerar)\s+(?:(?:com|a)\s+)?|(?:a|de|com)\s+)?(\d{1,4}(?:[.,]\d{1,4})?\s*%\s*(?:(?:do\s+)?cdi)?)\s*(?:[,;]?\s*(?:por favor|por gentileza|por exemplo|ao mes|por mes|por dia|por dia util))?[.!?]*$/i;

/** Resolve only short answers to an active reserve yield conversation. */
export function parsePortfolioChatReserveCdiReply(
  message: string,
): { percentage: number | undefined } | null {
  const normalized = message
    .trim()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
  const match = CDI_REPLY.exec(normalized);
  return match
    ? { percentage: parsePortfolioChatCdiPercentage(match[1]) }
    : null;
}
