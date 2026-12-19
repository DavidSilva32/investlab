import { expect, test } from "@playwright/test";
for (const width of [390, 1440])
  test(
    "home and planner journey, " + width + "px",
    async ({ page, baseURL }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.route("**/*", (r) =>
        r
          .request()
          .url()
          .startsWith(baseURL + "/")
          ? r.continue()
          : r.abort(),
      );
      await page.addInitScript(() =>
        localStorage.setItem(
          "investlab-cookie-consent",
          JSON.stringify({
            version: "rascunho-2026-10-19.1",
            choice: "rejected",
          }),
        ),
      );
      const issues: string[] = [];
      page.on("pageerror", (e) => issues.push(e.message));
      await page.goto("/");
      await page
        .getByRole("link", { name: "Experimentar", exact: true })
        .click();
      await expect(page).toHaveURL(/\/demonstracao#visita-financeira$/);
      await expect(page.locator("#visita-financeira")).toBeVisible();
      await page.goBack();
      await page
        .getByRole("link", { name: "Sou planejador financeiro" })
        .click();
      await expect(page).toHaveURL(/\/demonstracao#mesa-do-planejador$/);
      const planner = page.locator("#mesa-do-planejador");
      await planner.getByRole("button", { name: "Gerar resumo" }).click();
      const editor = planner.getByRole("textbox", {
        name: "Resumo para revisar",
      });
      const original = await editor.inputValue();
      await editor.fill("Nota sintética do teste integrado");
      await planner.getByRole("button", { name: "Salvar resumo" }).click();
      await expect(planner.getByRole("status")).toHaveText(
        "Resumo salvo neste navegador",
      );
      await page.reload();
      await expect(editor).toHaveValue("Nota sintética do teste integrado");
      await planner.getByRole("button", { name: "Restaurar original" }).click();
      await page
        .getByRole("alertdialog")
        .getByRole("button", { name: "Restaurar texto" })
        .click();
      await expect(editor).toHaveValue(original);
      await expect(editor).toBeFocused();
      await expect(planner.getByRole("status")).toHaveText(
        "Alterações não salvas",
      );
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(width);
      expect(issues).toEqual([]);
    },
  );

test("plays the real product clip only on request, muted, and can pause", async ({
  page,
}) => {
  await page.goto("/");
  const video = page.getByLabel("Visita em vídeo pelo painel do InvestLab");
  expect(
    await video.evaluate(
      (el: HTMLVideoElement) => el.paused && el.muted && !el.controls,
    ),
  ).toBe(true);
  await page.getByRole("button", { name: "Ver vídeo de 35 s" }).click();
  await expect
    .poll(() => video.evaluate((el: HTMLVideoElement) => el.currentTime))
    .toBeGreaterThan(0);
  expect(
    await video.evaluate((el: HTMLVideoElement) => {
      el.pause();
      return el.muted && el.controls && el.paused;
    }),
  ).toBe(true);
});

for (const width of [320, 1440]) {
  test(`public landing examples and lessons at ${width}px`, async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.setViewportSize({ width, height: 900 });

    for (const route of ["/", "/apresentacao"]) {
      await page.goto(route);
      await expect(page.getByRole("banner")).toHaveCSS(
        "background-image",
        /linear-gradient/,
      );
      await expect(
        page.getByRole("link", { name: "Entrar", exact: true }),
      ).toBeVisible();
      await expect(
        page.getByText("Veja como funciona · Valores ilustrativos"),
      ).toBeVisible();
      await expect(
        page.getByText("70% da meta", { exact: true }),
      ).toBeVisible();
      const bar = page
        .getByRole("article", { name: "Enxergue sua carteira" })
        .locator("[data-chart-reveal]");
      await expect(bar).toHaveCSS("animation-name", "none");
      const lessons = page.locator("#aprender video");
      await expect(lessons).toHaveCount(2);
      expect(
        await lessons.evaluateAll((elements) =>
          elements.every((element) => (element as HTMLVideoElement).paused),
        ),
      ).toBe(true);
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(width);
    }
  });
}

test("explains the month by keyboard and animates the chart only during scrolling", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/");
  const breakdown = page.getByText("Como chegamos a esse valor");
  await breakdown.focus();
  await expect(breakdown).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(
    page.getByText(/É o resultado dos registros do mês/),
  ).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(
    page.getByText(/É o resultado dos registros do mês/),
  ).toBeHidden();
  const stack = page
    .getByRole("article", { name: "Enxergue sua carteira" })
    .locator("[data-chart-reveal]");
  await stack.scrollIntoViewIfNeeded();
  await expect(stack).toHaveCSS("animation-timeline", "view()");
});

test.describe("touch landing", () => {
  test.use({
    hasTouch: true,
    isMobile: true,
    viewport: { width: 390, height: 844 },
  });

  test("reveals the cash calculation and keeps the invitation instructions reachable", async ({
    page,
  }) => {
    await page.goto("/");
    await page.getByText("Como chegamos a esse valor").tap();
    await expect(
      page.getByText(/É o resultado dos registros do mês/),
    ).toBeVisible();
    await page.getByText("Recebi um convite").tap();
    await expect(
      page.getByRole("link", { name: "Entrar na minha conta" }),
    ).toHaveAttribute("href", "/entrar");
  });
});

test("serves both landing lessons, captions and covers to anonymous visitors", async ({
  request,
}) => {
  for (const name of ["quanto-sobrou", "reserva-emergencia"]) {
    const path = `/videos/${name}`;
    const mp4 = await request.get(`${path}.mp4`, {
      headers: { Range: "bytes=0-1023" },
      maxRedirects: 0,
    });
    expect([200, 206]).toContain(mp4.status());
    expect(mp4.headers()["content-type"]).toContain("video/mp4");
    const vtt = await request.get(`${path}.pt-BR.vtt`, { maxRedirects: 0 });
    expect(vtt.ok()).toBe(true);
    expect(vtt.headers()["content-type"]).toContain("text/vtt");
    expect(await vtt.text()).toMatch(/^WEBVTT/);
    const poster = await request.get(`${path}.webp`, { maxRedirects: 0 });
    expect(poster.ok()).toBe(true);
    expect(poster.headers()["content-type"]).toContain("image/webp");
  }
});

test("the demo guides both audiences without adding marketing scenes", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 840 });
  await page.goto("/demonstracao");
  const nav = page.getByRole("navigation", {
    name: "Escolha por onde começar",
  });
  await nav.getByRole("link", { name: "Começar pelo meu mês" }).click();
  await expect(page).toHaveURL(/#visita-financeira$/);
  const tour = page.locator("#visita-financeira");
  await tour
    .getByRole("button", { name: /Adicionar compra de mercado/ })
    .click();
  await expect(tour.getByText("R$ 700", { exact: true })).toBeVisible();
  await expect(tour.getByRole("status")).toContainText("R$ 700");
  await nav.getByRole("link", { name: "Ver carteira" }).click();
  await expect(page).toHaveURL(/#explorar-demonstracao$/);
  await nav.getByRole("link", { name: "Sou planejador financeiro" }).click();
  await expect(page).toHaveURL(/#mesa-do-planejador$/);
  await expect(
    page
      .locator("#mesa-do-planejador")
      .getByRole("button", { name: "Gerar resumo" }),
  ).toBeVisible();
  await expect(page.getByText("Histórico de preço de fechamento")).toHaveCount(
    0,
  );
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(320);
});

test("shows example annual results on touch without contacting a financial source", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 820 });
  await page.goto("/");
  const company = page.getByRole("article", { name: "Olhe além da cotação." });
  await expect(
    company.getByRole("heading", { name: "Fundamentos anuais" }),
  ).toBeVisible();
  await expect(
    company.getByRole("heading", { name: "Patrimônio líquido" }),
  ).toBeVisible();
  await company.getByText("Ver resultados anuais").click();
  await expect(
    company.getByRole("cell", { name: "120", exact: true }),
  ).toBeVisible();
  await expect(
    company.getByRole("cell", { name: "18", exact: true }),
  ).toBeVisible();
});

test("reveals the charts once without native scroll timelines and leaves all data visible", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const supports = CSS.supports.bind(CSS);
    CSS.supports = (...args: [string] | [string, string]) =>
      args[0].includes("animation-timeline")
        ? false
        : args.length === 1
          ? supports(args[0])
          : supports(args[0], args[1]);
  });
  await page.goto("/");
  await page.addStyleTag({
    content: "[data-landing-motion] { animation: none !important; }",
  });
  const bars = page
    .getByRole("article", { name: "Entenda seu mês" })
    .locator('[data-landing-motion="bar"]');
  const bar = bars.first();
  expect(await bar.evaluate((e) => getComputedStyle(e).transform)).toBe("none");
  await bar.scrollIntoViewIfNeeded();
  await expect
    .poll(() => bar.evaluate((e) => e.getAnimations().length))
    .toBeGreaterThan(0);
  await expect
    .poll(() => bar.evaluate((e) => getComputedStyle(e).transform))
    .toBe("none");
  await expect(page.getByText("R$ 800", { exact: true })).toBeVisible();
});
