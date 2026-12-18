import { expect, test } from "@playwright/test";

test("public login and legal pages remain reachable without a session", async ({
  page,
}) => {
  await page.goto("/login");
  await expect(page).toHaveURL(/\/entrar$/);
  await expect(
    page.getByText("Acesse sua conta", { exact: true }),
  ).toBeVisible();

  await page.goto("/cookies");
  await expect(page).toHaveURL(/\/cookies$/);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

  for (const route of ["/privacidade", "/termos-de-uso"]) {
    const response = await page.goto(route);
    expect(response?.status()).toBe(200);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  }
});

test("cookie preferences remain accessible after an accept or reject choice", async ({
  page,
}) => {
  await page.goto("/cookies");

  const banner = page.getByRole("region", { name: "Preferências de cookies" });
  await expect(banner).toBeVisible();
  await page.getByRole("button", { name: "Rejeitar" }).click();
  await expect(banner).toBeHidden();

  await page
    .getByRole("button", { name: "Rever preferências de cookies" })
    .click();
  await expect(banner).toBeVisible();
  await page.getByRole("button", { name: "Aceitar cookies" }).click();
  await expect(banner).toBeHidden();

  await page.reload();
  await expect(
    page.getByRole("region", { name: "Preferências de cookies" }),
  ).toBeHidden();
});

for (const width of [320, 390, 768, 1440]) {
  test(`visitors can read the landing and open the planner demo at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 850 });
    await page.goto("/apresentacao");

    await expect(
      page.getByRole("heading", {
        name: "Veja o que mudou nas finanças. Combine o próximo passo.",
      }),
    ).toBeVisible();
    const review = page.getByRole("region", { name: "Revisão de novembro" });
    await expect(review.getByText("Revisão fictícia")).toBeVisible();
    await expect(
      review.getByRole("heading", { name: "Próximo passo" }),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Organizar minhas finanças" }),
    ).toHaveAttribute("href", "/demonstracao#visita-financeira");
    const preview = page.getByRole("region", {
      name: "Prévia fictícia da vida financeira no InvestLab",
    });
    await expect(preview.getByText("Sobra registrada no mês")).toBeVisible();
    await expect(preview.getByText("R$ 800")).toBeVisible();
    await expect(
      preview.getByText("O que ainda falta pagar não entra nessa sobra."),
    ).toBeVisible();
    await expect(preview.getByText("75% da meta")).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);

    await page.getByRole("button", { name: "Rejeitar" }).click();
    const demo = page.getByRole("link", { name: "Ver demonstração" });
    await demo.focus();
    await expect(demo).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/demonstracao#mesa-do-planejador$/);
    await expect(
      page.getByRole("heading", { name: "Prepare uma reunião de exemplo" }),
    ).toBeVisible();
  });
}

test("the personal path opens the interactive example directly", async ({
  page,
}) => {
  await page.goto("/apresentacao");
  await page.getByRole("button", { name: "Rejeitar", exact: true }).click();
  await page.getByRole("link", { name: "Organizar minhas finanças" }).click();
  await expect(page).toHaveURL(/\/demonstracao#visita-financeira$/);
  await expect(
    page.locator("#visita-financeira").getByRole("heading", {
      name: "Do mês à carteira, em três passos",
    }),
  ).toBeInViewport();
});

test("the landing only advertises the available beta and links to its registration", async ({
  page,
}) => {
  await page.goto("/apresentacao");
  const access = page.getByRole("region", {
    name: "Comece pelo período beta.",
  });
  await expect(access.getByText("Beta gratuito")).toBeVisible();
  await expect(
    access.getByText("A assinatura paga ainda não está disponível."),
  ).toBeVisible();
  await expect(access.getByText("R$ 19,90")).toHaveCount(0);
  await page.getByRole("button", { name: "Rejeitar" }).click();
  await access.getByRole("link", { name: "Criar conta beta gratuita" }).click();
  await expect(page).toHaveURL(/\/cadastro$/);
  await expect(page.getByText("Acesso beta gratuito")).toBeVisible();
});

test("a mobile visitor can finish the fictional tour without signing in", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 812 });
  await page.goto("/demonstracao");
  await page.getByRole("button", { name: "Rejeitar", exact: true }).click();
  await expect(page.getByText("R$ 800", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Ver a reserva" }).click();
  await expect(page.getByText(/faltam R\$ 2.500/)).toBeVisible();
  await page.getByRole("button", { name: "Experimentar o assistente" }).click();
  await page
    .getByRole("button", { name: "Onde está a maior parte da minha carteira?" })
    .click();
  await expect(page.getByText(/40% dos R\$ 46\.000/)).toBeVisible();
  await page
    .getByRole("link", { name: "Explorar a carteira de exemplo" })
    .click();
  await expect(page).toHaveURL(/\/demonstracao#explorar-demonstracao$/);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(360);
});

test.describe("mobile touch", () => {
  test.use({ hasTouch: true, viewport: { width: 320, height: 640 } });

  test("mobile visitors can open the demo without making a cookie choice", async ({
    page,
  }) => {
    await page.goto("/apresentacao");
    const banner = page.getByRole("region", {
      name: "Preferências de cookies",
    });
    await expect(banner).toBeVisible();
    const reject = banner.getByRole("button", {
      name: "Rejeitar",
      exact: true,
    });
    const accept = banner.getByRole("button", {
      name: "Aceitar cookies",
      exact: true,
    });
    for (const button of [reject, accept]) {
      await expect(button).toBeInViewport();
      expect((await button.boundingBox())?.height).toBeGreaterThanOrEqual(44);
    }
    expect((await reject.boundingBox())?.y).toBe(
      (await accept.boundingBox())?.y,
    );
    await expect(
      banner.getByRole("link", { name: "Leia a Política de Cookies" }),
    ).toBeVisible();

    await page.getByRole("link", { name: "Ver demonstração" }).tap();
    await expect(page).toHaveURL(/\/demonstracao#mesa-do-planejador$/);
    await expect(banner).toBeVisible();
    await reject.tap();
    await expect(banner).toBeHidden();
  });
});

test("the invitation path explains both steps without an invitation code in the URL", async ({
  page,
}) => {
  await page.goto("/apresentacao");
  const disclosure = page.getByText("Recebi um convite", { exact: true });
  await expect(
    page.getByRole("link", { name: "Entrar na minha conta" }),
  ).toBeHidden();
  await disclosure.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByText(/Entre com o e-mail do convite/)).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Entrar na minha conta" }),
  ).toHaveAttribute("href", "/entrar");
  await expect(
    page.getByRole("link", { name: "Já entrei: abrir compartilhamento" }),
  ).toHaveAttribute(
    "href",
    "/privacidade-conta#compartilhamento-com-planejador",
  );
});
