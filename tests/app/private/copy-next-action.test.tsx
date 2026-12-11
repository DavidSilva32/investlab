// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CopyNextAction } from "@/app/(private)/mesa-do-planejador/copy-next-action";

const fixture = "Separar comprovantes para a próxima conversa.";
const originalClipboard = Object.getOwnPropertyDescriptor(
  navigator,
  "clipboard",
);

afterEach(() => {
  cleanup();
  if (originalClipboard) {
    Object.defineProperty(navigator, "clipboard", originalClipboard);
  } else {
    Reflect.deleteProperty(navigator, "clipboard");
  }
});

function installClipboard(writeText: (value: string) => Promise<void>) {
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: { writeText },
  });
}

describe("cópia do próximo passo do planejador", () => {
  it("copia apenas o combinado salvo após abrir e conferir a prévia", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    installClipboard(writeText);
    render(
      <>
        <p>Saldo fictício: R$ 3.000,00</p>
        <p>cliente@example.test</p>
        <CopyNextAction text={fixture} dueDate="2026-12-18" />
      </>,
    );

    expect(screen.queryByRole("textbox")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Preparar cópia" }));
    const text = `Próximo passo: ${fixture}\nPrazo: 18/12/2026`;
    expect((screen.getByRole("textbox") as HTMLTextAreaElement).value).toBe(
      text,
    );
    expect(writeText).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Copiar combinado" }));
    await waitFor(() =>
      expect(screen.getByRole("status").textContent).toContain(
        "Combinado copiado.",
      ),
    );
    expect(writeText).toHaveBeenCalledTimes(1);
    expect(writeText).toHaveBeenCalledWith(text);

    fireEvent.click(screen.getByRole("button", { name: "Ocultar prévia" }));
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  it("seleciona a prévia para cópia manual se a área de transferência falhar", async () => {
    installClipboard(vi.fn().mockRejectedValue(new Error("negado")));
    render(<CopyNextAction text={fixture} dueDate={null} />);
    fireEvent.click(screen.getByRole("button", { name: "Preparar cópia" }));
    const preview = screen.getByRole("textbox") as HTMLTextAreaElement;
    expect(preview.value).toBe(`Próximo passo: ${fixture}`);
    fireEvent.click(screen.getByRole("button", { name: "Copiar combinado" }));
    await waitFor(() =>
      expect(screen.getByRole("status").textContent).toContain(
        "Copie o texto selecionado.",
      ),
    );
    expect(document.activeElement).toBe(preview);
    expect(preview.selectionStart).toBe(0);
    expect(preview.selectionEnd).toBe(preview.value.length);
  });

  it("não exibe ação quando nada foi salvo", () => {
    render(<CopyNextAction text=" " dueDate={null} />);
    expect(screen.queryByRole("button")).toBeNull();
  });
});
