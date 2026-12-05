// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it } from "vitest";
import { MonthlyBalanceLesson } from "@/app/(private)/learn/_components/monthly-balance-lesson";

afterEach(cleanup);

it("opens the lesson on demand and explains why planned receipts don't count", async () => {
  const user = userEvent.setup();
  render(<MonthlyBalanceLesson />);
  const trigger = screen.getByRole("button", {
    name: "Praticar: quanto sobrou?",
  });
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(document.querySelector("video")).toBeNull();

  trigger.focus();
  await user.keyboard("{Enter}");
  const dialog = screen.getByRole("dialog", { name: "Quanto sobrou no mês?" });
  const lesson = within(dialog);
  const video = lesson.getByLabelText("Vídeo educativo: Quanto sobrou no mês");
  expect(video.getAttribute("preload")).toBe("none");
  expect(video.querySelector("track")?.getAttribute("srclang")).toBe("pt-BR");

  await user.click(lesson.getByRole("button", { name: "Ler resumo da aula" }));
  await user.click(lesson.getByRole("button", { name: "Ir para o exercício" }));
  expect(
    document.activeElement?.contains(
      lesson.getByRole("heading", { name: "Quanto sobrou nos registros?" }),
    ),
  ).toBe(true);
  expect(lesson.queryByText("Fora da conta por enquanto")).toBeNull();
  await user.click(lesson.getByRole("button", { name: "R$ 700" }));
  expect(lesson.getByRole("status").textContent).toContain(
    "R$ 700 foi o que saiu",
  );
  await user.click(lesson.getByRole("button", { name: "R$ 500" }));
  expect(lesson.getByText("Fora da conta por enquanto")).toBeTruthy();
  expect(lesson.getByRole("status").textContent).toContain(
    "Deixe a previsão de fora",
  );
  expect(lesson.getByRole("status").textContent).toContain("Tente de novo.");
  await user.click(lesson.getByRole("button", { name: "R$ 300" }));
  expect(lesson.getByRole("status").textContent).toContain("Acertou!");
  expect(lesson.getByRole("status").textContent).toContain(
    "Os R$ 200 ainda não entraram",
  );
  expect(
    lesson.getByRole("link", { name: "Abrir Finanças" }).getAttribute("href"),
  ).toBe("/financas");
  await user.keyboard("{Escape}");
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(document.activeElement).toBe(trigger);
});
