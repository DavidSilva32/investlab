// @vitest-environment jsdom
import {
  cleanup,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it } from "vitest";
import { ReserveLearning } from "@/app/(private)/learn/_components/reserve-learning";

afterEach(cleanup);

it("lets the learner open the exercise without watching the video", async () => {
  const user = userEvent.setup();
  render(<ReserveLearning />);
  expect(document.querySelector("video")).toBeNull();
  await user.click(
    screen.getByRole("button", { name: "Praticar com um exemplo" }),
  );
  expect(
    screen.getByText("Quanto dá um mês só de gastos essenciais?"),
  ).toBeTruthy();
  expect(document.querySelector("video")).toBeNull();
});

it("supports dismissal and the path from video summary to independent exercise", async () => {
  const user = userEvent.setup();
  render(<ReserveLearning />);
  const videoButton = screen.getByRole("button", {
    name: "Ver vídeo de reserva",
  });
  await user.click(videoButton);
  await user.keyboard("{Escape}");
  await waitFor(() => expect(document.activeElement).toBe(videoButton));
  await user.keyboard("{Enter}");
  const dialog = screen.getByRole("dialog", { name: "Reserva de emergência" });
  const player = within(dialog).getByLabelText(
    "Vídeo educativo: Reserva de emergência",
  );
  expect(player.getAttribute("preload")).toBe("none");
  expect(player.querySelector("track")?.getAttribute("srclang")).toBe("pt-BR");
  expect(player.hasAttribute("autoplay")).toBe(false);
  await user.click(
    within(dialog).getByRole("button", { name: "Ler resumo da aula" }),
  );
  expect(within(dialog).getByText(/R\$ 1.250/)).toBeTruthy();
  await user.click(
    within(dialog).getByRole("button", { name: "Ir para o exercício" }),
  );
  const practice = screen.getByRole("button", {
    name: "Praticar com um exemplo",
  });
  expect(practice.getAttribute("aria-expanded")).toBe("true");
  await waitFor(() => expect(document.activeElement).toBe(practice));
  await user.click(screen.getByRole("button", { name: "R$ 1.500" }));
  expect(screen.getByRole("status").textContent).toContain("Acertou!");
});
