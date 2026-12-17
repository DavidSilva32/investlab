import { normalizePortfolioChatText } from "@/lib/portfolio-chat-intent";

type NavigationLink = { href: string; label: string };

type NavigationReply = {
  content: string;
  links: readonly NavigationLink[];
};

const reserveLink = {
  href: "/carteira?panel=objectives&objective=reserve",
  label: "Abrir reserva de emergência",
};
const movementsLink = {
  href: "/carteira?view=movements",
  label: "Abrir movimentações da carteira",
};
const financesLink = {
  href: "/financas",
  label: "Abrir Finanças",
};

const destinations = [
  {
    subject: /^(?:reserva(?: de emergencia)?|fundo de emergencia)$/,
    content: "Na Carteira, abra Objetivos → Reserva de emergência.",
    links: [reserveLink],
  },
  {
    subject: /^(?:carteira(?: de (?:investimentos|ativos))?|investimentos)$/,
    content: "Na Carteira, a Visão geral reúne seus investimentos registrados.",
    links: [{ href: "/carteira", label: "Abrir carteira" }],
  },
  {
    subject: /^(?:ativos|posicoes|papeis)(?: (?:na|da) carteira)?$/,
    content: "Na Carteira, abra Posições para ver os ativos registrados.",
    links: [{ href: "/carteira?view=positions", label: "Abrir posições" }],
  },
  {
    subject: /^(?:objetivos(?: pessoais)?|metas(?: financeiras)?)$/,
    content: "Na Carteira, abra Objetivos para acompanhar as suas metas.",
    links: [{ href: "/carteira?panel=objectives", label: "Abrir objetivos" }],
  },
  {
    subject:
      /^(?:extrato (?:da b3|da corretora|da carteira|de investimentos)|movimentacoes(?: da carteira| de investimentos)?|historico de movimentacoes|compras e vendas)$/,
    content:
      "Na Carteira, abra Movimentações para consultar o histórico registrado, não um extrato oficial da corretora.",
    links: [movementsLink],
  },
  {
    subject:
      /^(?:lancamentos(?: financeiros)?|receitas e despesas|extrato (?:bancario|da conta)|financas)$/,
    content:
      "Em Finanças, abra Lançamentos e vencimentos para consultar o que foi registrado. Isso não substitui o extrato do banco.",
    links: [financesLink],
  },
  {
    subject: /^extrato$/,
    content:
      "Você quer consultar movimentações de investimentos ou lançamentos financeiros? São telas diferentes:",
    links: [movementsLink, financesLink],
  },
] satisfies ReadonlyArray<NavigationReply & { subject: RegExp }>;

const locationRequest =
  /^(?:por favor )?(?:(?:aonde|onde)(?: e que| que)? (?:eu )?(?:(?:posso|consigo) )?(?:vejo|ver|encontro|encontrar|consulto|consultar|acesso|acessar|abro|abrir|fica|ficam|esta|estao|ta|aparece|aparecem)|em qual (?:tela|aba|pagina) (?:eu )?(?:vejo|encontro|fica|ficam)|como (?:eu )?(?:posso )?(?:ver|vejo|encontrar|encontro|acessar|acesso|abrir|abro)) /;

export function resolvePortfolioChatNavigation(
  message: string,
): NavigationReply | undefined {
  const text = normalizePortfolioChatText(message);
  if (!locationRequest.test(text)) return undefined;

  // Match a known destination, never a partial phrase like "quanto tenho na reserva".
  const subject = text
    .replace(locationRequest, "")
    .replace(/^(?:(?:o|a|os|as|meu|minha|meus|minhas) )+/, "")
    .replace(/(?: (?:aqui|no app|no aplicativo|no investlab|por favor))+$/, "");
  return destinations.find((destination) => destination.subject.test(subject));
}
