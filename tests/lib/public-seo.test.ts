import { describe, expect, it } from "vitest";
import robots from "@/app/robots";
import sitemap from "@/app/sitemap";
import { publicPageMetadata, publicSiteOrigin } from "@/lib/public-seo";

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
});
