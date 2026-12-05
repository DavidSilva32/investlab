import type { Metadata } from "next";

export const publicSiteOrigin = "https://investlab-amber.vercel.app";

const publicPages = {
  "/apresentacao": {
    title: "InvestLab | Entenda quanto sobrou no mês",
    description:
      "Registre seus gastos, veja para onde foi seu dinheiro e descubra quanto sobrou no mês. Experimente o InvestLab sem cadastro.",
  },
  "/demonstracao": {
    title: "Demonstração do InvestLab | Teste sem cadastro",
    description:
      "Registre uma compra de exemplo e veja quanto sobra no mês. A demonstração usa dados de exemplo e não salva seus lançamentos.",
  },
} as const;

export const publicIndexablePaths = Object.keys(publicPages);

export function publicPageMetadata(path: keyof typeof publicPages): Metadata {
  const { title, description } = publicPages[path];
  const url = new URL(path, publicSiteOrigin).href;

  return {
    title,
    description,
    alternates: { canonical: url },
    robots: { index: true, follow: true },
    openGraph: {
      type: "website",
      locale: "pt_BR",
      siteName: "InvestLab",
      title,
      description,
      url,
      images: [
        {
          url: new URL("/videos/visita-investlab.webp", publicSiteOrigin).href,
          alt: "Painel de finanças do InvestLab com um exemplo de resumo do mês",
        },
      ],
    },
  };
}

const publicUtilityPages = {
  "/entrar": {
    title: "Entrar no InvestLab",
    description:
      "Acesse sua conta do InvestLab para acompanhar suas finanças e seus investimentos.",
  },
  "/cadastro": {
    title: "Criar conta beta | InvestLab",
    description:
      "Crie uma conta para experimentar o beta gratuito do InvestLab.",
  },
  "/privacidade": {
    title: "Política de Privacidade | InvestLab",
    description:
      "Entenda quais dados o InvestLab usa e como consultar suas opções de privacidade.",
  },
  "/termos-de-uso": {
    title: "Termos de Uso | InvestLab",
    description: "Consulte as condições de acesso e uso do InvestLab.",
  },
  "/cookies": {
    title: "Política de Cookies | InvestLab",
    description:
      "Veja como o InvestLab usa cookies e como mudar suas preferências no navegador.",
  },
} as const;

export function publicUtilityPageMetadata(
  path: keyof typeof publicUtilityPages,
): Metadata {
  return {
    ...publicUtilityPages[path],
    robots: { index: false, follow: false },
  };
}
