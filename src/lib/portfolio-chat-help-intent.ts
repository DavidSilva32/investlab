import { normalizePortfolioChatText } from "@/lib/portfolio-chat-intent";

// Match explicit requests for product support, not generic help or financial advice.
const requestPrefix =
  /^(?:por favor )?(?:(?:eu )?(?:quero|queria|gostaria de|preciso|posso|vou) |como (?:posso |faco para )?)?/;
const contact =
  /^(?:(?:falar|conversar|entrar em contato) (?:com (?:o |a )?suporte(?: do investlab)?|com (?:a )?equipe (?:do )?investlab|pelo whatsapp da equipe)|qual (?:e )?o (?:whatsapp d[oe] (?:suporte|investlab)|canal de suporte(?: do investlab)?))(?: por favor)?$/;
const report =
  /^(?:relatar|reportar|comunicar|relato|reporto|comunico) (?:um |o )?(?:erro|bug|problema)(?: (?:no|do) (?:app|aplicativo|investlab)(?: .+)?| na plataforma(?: .+)?)?$/;
const feedback =
  /^(?:(?:sugerir|sugiro) (?:uma )?melhoria|(?:enviar|dar|deixar|envio) (?:um |uma )?(?:feedback|sugestao))(?: (?:para (?:o )?investlab|(?:no|sobre o) (?:app|aplicativo))(?: .+)?)?$/;

export function isPortfolioChatHelpIntent(text: string) {
  const request = normalizePortfolioChatText(text).replace(requestPrefix, "");
  return (
    contact.test(request) || report.test(request) || feedback.test(request)
  );
}
