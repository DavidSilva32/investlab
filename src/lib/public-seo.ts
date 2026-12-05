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
