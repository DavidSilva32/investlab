import { expect, test } from "@playwright/test";
import { addSignedInSession } from "./helpers/session";

test("trilhas em tela pequena levam a finanças, reserva e cursos", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.route("**/api/**", (route) => route.abort("blockedbyclient"));
  await addSignedInSession(page);

  await page.goto("/aprender");
  const trails = page.getByRole("region", { name: "Trilhas de aprendizado" });
  await expect(trails).toBeVisible();
  await expect(trails.getByRole("heading", { level: 3 })).toHaveText([
    "Entenda seu dinheiro",
    "Monte sua reserva",
    "Conheça as classes de ativos",
  ]);
  expect(
    await trails.evaluate(
      (element) => element.scrollWidth <= element.clientWidth,
    ),
  ).toBe(true);
  await trails.getByRole("link", { name: "Ver todos os cursos" }).click();
  await expect(page).toHaveURL(/\/aprender#cursos$/);
  await expect(
    page.getByRole("heading", { name: "Escolha um curso" }),
  ).toBeInViewport();

  await trails.getByRole("link", { name: "Estudar renda fixa" }).click();
  await expect(page).toHaveURL(/class=fixed_income#class-content$/);
  await expect(page.getByRole("region", { name: "Renda fixa" })).toBeVisible();

  await page.goto("/aprender");
  await trails.getByRole("link", { name: "Abrir Finanças" }).click();
  await expect(page).toHaveURL(/\/financas$/);

  await page.goto("/aprender");
  await trails.getByRole("link", { name: "Abrir minha reserva" }).click();
  await expect(page).toHaveURL(
    /\/carteira\?panel=objectives&objective=reserve$/,
  );
});
