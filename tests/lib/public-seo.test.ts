import { describe, expect, it } from "vitest";
import robots from "@/app/robots";
import sitemap from "@/app/sitemap";
import {
  publicPageMetadata,
  publicSiteOrigin,
  publicUtilityPageMetadata,
} from "@/lib/public-seo";

describe("public InvestLab search metadata", () => {
  it("lists only the canonical presentation and interactive demo", () => {
    expect(sitemap()).toEqual([
      { url: `${publicSiteOrigin}/apresentacao` },
      { url: `${publicSiteOrigin}/demonstracao` },
    ]);
  });

  it("allows crawlers to see page-level robots metadata", () => {
    expect(robots()).toEqual({
      rules: { userAgent: "*", allow: "/" },
      sitemap: `${publicSiteOrigin}/sitemap.xml`,
    });
  });

  it.each(["/apresentacao", "/demonstracao"] as const)(
    "describes %s using its canonical URL and a public sharing image",
    (path) => {
      const page = publicPageMetadata(path);
      const expectedUrl = `${publicSiteOrigin}${path}`;
      expect(page.title).toContain("InvestLab");
      expect(page.description?.length).toBeGreaterThan(40);
      expect(page.alternates?.canonical).toBe(expectedUrl);
      expect(page.robots).toEqual({ index: true, follow: true });
      expect(page.openGraph).toMatchObject({
        url: expectedUrl,
        locale: "pt_BR",
        images: [{ url: `${publicSiteOrigin}/videos/visita-investlab.webp` }],
      });
    },
  );
  it.each([
    ["/entrar", "Entrar no InvestLab"],
    ["/cadastro", "Criar conta beta | InvestLab"],
    ["/privacidade", "Política de Privacidade | InvestLab"],
    ["/termos-de-uso", "Termos de Uso | InvestLab"],
    ["/cookies", "Política de Cookies | InvestLab"],
  ] as const)(
    "labels %s without claiming a canonical or inviting indexation",
    (path, title) => {
      const metadata = publicUtilityPageMetadata(path);
      expect(metadata.title).toBe(title);
      expect(metadata.description).toBeTruthy();
      expect(metadata.robots).toEqual({ index: false, follow: false });
      expect(metadata.alternates).toBeUndefined();
      expect(sitemap().some(({ url }) => new URL(url).pathname === path)).toBe(
        false,
      );
    },
  );
});
