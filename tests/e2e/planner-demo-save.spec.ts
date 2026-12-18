import { expect, test } from "@playwright/test";

for (const width of [390, 1280]) {
  test(
    "saves and restores the planner summary by scenario at " + width + "px",
    async ({ page }) => {
      await page.setViewportSize({ width, height: 850 });
      await page.goto("/demonstracao#mesa-do-planejador");
      const planner = page.locator("#mesa-do-planejador");
      const editor = planner.getByRole("textbox", {
        name: "Resumo para revisar",
      });
      const save = planner.getByRole("button", { name: "Salvar resumo" });

      await planner.getByRole("button", { name: "Gerar resumo" }).click();
      await expect(editor).toBeFocused();
      await editor.fill("Notas locais A");
      await expect(planner.getByRole("status")).toHaveText(
        "Alterações não salvas",
      );
      await save.click();
      await expect(planner.getByRole("status")).toHaveText(
        "Resumo salvo neste navegador",
      );

      await planner.getByRole("button", { name: "Primeira revisão" }).click();
      await planner.getByRole("button", { name: "Gerar resumo" }).click();
      await editor.fill("Notas locais B");
      await save.click();
      await page.reload();
      await expect(
        planner.getByRole("button", { name: "Primeira revisão" }),
      ).toHaveAttribute("aria-pressed", "true");
      await expect(editor).toHaveValue("Notas locais B");
      await editor.fill("Mudança não salva");
      await planner
        .getByRole("button", { name: "Voltar ao último salvo" })
        .click();
      await expect(editor).toHaveValue("Notas locais B");

      await planner.getByRole("button", { name: "Restaurar original" }).click();
      await page
        .getByRole("alertdialog")
        .getByRole("button", { name: "Restaurar texto" })
        .click();
      await expect(editor).toHaveValue(/Primeira revisão de Cliente B/);
      await expect(editor).toBeFocused();
      await expect(planner.getByRole("status")).toHaveText(
        "Alterações não salvas",
      );
      await save.click();
      await page.reload();
      await expect(editor).toHaveValue(/Primeira revisão de Cliente B/);
      await planner.getByRole("button", { name: "Revisão mensal" }).click();
      await expect(editor).toHaveValue("Notas locais A");
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(width);
    },
  );
}

test("keeps a public planner draft editable when storage is blocked", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const write = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key === "investlab:planner-demo:v1")
        throw new DOMException("Storage unavailable", "QuotaExceededError");
      return write.call(this, key, value);
    };
  });
  await page.goto("/demonstracao#mesa-do-planejador");
  const planner = page.locator("#mesa-do-planejador");
  await planner.getByRole("button", { name: "Gerar resumo" }).click();
  const editor = planner.getByRole("textbox", { name: "Resumo para revisar" });
  await editor.fill("Copiar antes de sair");
  await planner.getByRole("button", { name: "Salvar resumo" }).click();
  await expect(planner.getByRole("status")).toContainText(
    "Não foi possível salvar neste navegador",
  );
  await expect(editor).toHaveValue("Copiar antes de sair");
});
