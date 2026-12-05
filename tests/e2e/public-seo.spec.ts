import { expect, test } from "@playwright/test";

test("publishes selected canonical pages and meaningful noindex metadata in public HTML", async ({
  request,
}) => {
  const crawler = { "user-agent": "Twitterbot/1.0" };
  const sitemap = await request.get("/sitemap.xml", { maxRedirects: 0 });
  expect(sitemap.status()).toBe(200);
  expect(sitemap.headers()["content-type"]).toContain("xml");
  expect(
    [...(await sitemap.text()).matchAll(/<loc>([^<]+)<\/loc>/g)].map(
      (match) => new URL(match[1]).pathname,
    ),
  ).toEqual(["/apresentacao", "/demonstracao"]);

  for (const [path, title] of [
    ["/entrar", "Entrar no InvestLab"],
    ["/cadastro", "Criar conta beta | InvestLab"],
    ["/privacidade", "Política de Privacidade | InvestLab"],
    ["/termos-de-uso", "Termos de Uso | InvestLab"],
    ["/cookies", "Política de Cookies | InvestLab"],
  ]) {
    const response = await request.get(path, {
      headers: crawler,
      maxRedirects: 0,
    });
    expect(response.status()).toBe(200);
    const html = await response.text();
    expect(html).toContain(`<title>${title}</title>`);
    expect(html).toContain('name="robots" content="noindex, nofollow"');
  }
});
