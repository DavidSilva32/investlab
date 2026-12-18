// @vitest-environment jsdom
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { MeetingDraft } from "@/app/(private)/mesa-do-planejador/meeting-draft";

afterEach(cleanup);

function pendingSave() {
  let finish = (_result: unknown) => {};
  const save = vi.fn(
    (_text: string) =>
      new Promise<unknown>((resolve) => {
        finish = resolve;
      }),
  );
  return { save, finish: (result: unknown) => finish(result) };
}

function start(template: string) {
  fireEvent.click(screen.getByRole("button", { name: "Gerar resumo" }));
  const editor = screen.getByRole("textbox", { name: "Resumo para revisar" });
  fireEvent.change(editor, { target: { value: template } });
  fireEvent.click(screen.getByRole("button", { name: "Guardar no histórico" }));
  return editor;
}

it("preserva o texto digitado enquanto guarda a versão enviada", async () => {
  const { save, finish } = pendingSave();
  render(
    <MeetingDraft template="Exemplo" save={save} copy={vi.fn()}>
      {null}
    </MeetingDraft>,
  );
  const editor = start("Versão 1");
  fireEvent.change(editor, { target: { value: "Versão 2" } });
  await act(async () => finish({ ok: true }));
  expect(save.mock.calls).toEqual([["Versão 1"]]);
  expect(screen.getByRole("textbox")).toBe(editor);
  expect((editor as HTMLTextAreaElement).value).toBe("Versão 2");
});

it("fecha só quando a versão enviada ainda é a atual e o envio deu certo", async () => {
  const { save, finish } = pendingSave();
  render(
    <MeetingDraft template="Exemplo" save={save} copy={vi.fn()}>
      {null}
    </MeetingDraft>,
  );
  const editor = start("Rascunho");
  await act(async () => finish(undefined));
  expect(screen.getByRole("textbox")).toBe(editor);
  expect((editor as HTMLTextAreaElement).value).toBe("Rascunho");
  fireEvent.click(screen.getByRole("button", { name: "Guardar no histórico" }));
  await act(async () => finish({ ok: true }));
  expect(screen.queryByRole("textbox")).toBeNull();
});

it("não aplica a confirmação antiga a outra ficha", async () => {
  const { save, finish } = pendingSave();
  const copy = vi.fn();
  const view = render(
    <MeetingDraft key="a" template="Ficha A" save={save} copy={copy}>
      {null}
    </MeetingDraft>,
  );
  start("Rascunho A");
  view.rerender(
    <MeetingDraft key="b" template="Ficha B" copy={copy}>
      {null}
    </MeetingDraft>,
  );
  expect(screen.queryByRole("textbox")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Gerar resumo" }));
  await act(async () => finish({ ok: true }));
  expect((screen.getByRole("textbox") as HTMLTextAreaElement).value).toBe(
    "Ficha B",
  );
});

it("reenvia apenas a edição mais recente depois de uma falha", async () => {
  const { save, finish } = pendingSave();
  const copy = vi.fn();
  render(
    <MeetingDraft template="Exemplo" save={save} copy={copy}>
      {null}
    </MeetingDraft>,
  );
  const editor = start("Versão 1");
  fireEvent.change(editor, { target: { value: "Versão 2" } });
  await act(async () => finish(undefined));

  expect(save.mock.calls).toEqual([["Versão 1"]]);
  expect((editor as HTMLTextAreaElement).value).toBe("Versão 2");
  fireEvent.click(screen.getByRole("button", { name: "Copiar resumo" }));
  expect(copy.mock.calls).toEqual([["Versão 2", "Resumo copiado."]]);

  fireEvent.click(screen.getByRole("button", { name: "Guardar no histórico" }));
  expect(save.mock.calls).toEqual([["Versão 1"], ["Versão 2"]]);
  await act(async () => finish({ ok: true }));
  expect(screen.queryByRole("textbox")).toBeNull();
});

it("mantém a edição disponível durante a gravação, sem duplicar o envio", async () => {
  const { save, finish } = pendingSave();
  const copy = vi.fn();
  const view = render(
    <MeetingDraft template="Exemplo" save={save} copy={copy}>
      {null}
    </MeetingDraft>,
  );
  const editor = start("Versão 1");
  view.rerender(
    <MeetingDraft template="Modelo atualizado" save={save} copy={copy} busy>
      {null}
    </MeetingDraft>,
  );

  const saveButton = screen.getByRole("button", {
    name: "Guardar no histórico",
  });
  expect((saveButton as HTMLButtonElement).disabled).toBe(true);
  fireEvent.click(saveButton);
  fireEvent.change(editor, { target: { value: "Versão 2" } });
  expect((editor as HTMLTextAreaElement).value).toBe("Versão 2");
  expect(save.mock.calls).toEqual([["Versão 1"]]);

  await act(async () => finish({ ok: true }));
  expect((screen.getByRole("textbox") as HTMLTextAreaElement).value).toBe(
    "Versão 2",
  );
});
