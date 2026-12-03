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

for (const width of [360, 1440]) {
  test(`visitors can read the financial landing and open the demo at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 850 });
    await page.goto("/apresentacao");

    await expect(
      page.getByRole("heading", {
        name: "Organize seu dinheiro. Invista com mais clareza.",
      }),
    ).toBeVisible();
    const preview = page.getByRole("region", {
      name: "Prévia fictícia da vida financeira no InvestLab",
    });
    await expect(preview.getByText("R$ 800")).toBeVisible();
    await expect(preview.getByText("75% da meta")).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);

    await page.getByRole("button", { name: "Rejeitar" }).click();
    const demo = page.getByRole("link", { name: "Testar sem cadastro" });
    await demo.focus();
    await expect(demo).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/demonstracao$/);
    await expect(page.getByRole("tab", { name: "Posições" })).toBeVisible();
  });
}
