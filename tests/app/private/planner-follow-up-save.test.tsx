// @vitest-environment jsdom
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { PlannerFollowUp } from "@/app/(private)/mesa-do-planejador/planner-desk";

vi.mock("@/components/ui/date-picker-field", () => ({
  DatePickerField: ({
    label,
    value,
    onChange,
  }: {
    label: string;
    value: string;
    onChange: (value: string) => void;
  }) => (
    <input
      aria-label={label}
      value={value}
      onChange={(event) => onChange(event.target.value)}
    />
  ),
}));

afterEach(cleanup);

it("preserva ação e prazo editados durante o salvamento e ignora confirmações antigas", async () => {
  const finish: ((result: unknown) => void)[] = [];
  const onSave = vi.fn(
    (_action: unknown) =>
      new Promise<unknown>((resolve) => finish.push(resolve)),
  );
  render(
    <PlannerFollowUp
      next={{ text: "Original", dueDate: null, completed: false }}
      history={[]}
      busy={false}
      onSave={onSave}
    />,
  );

  const action = () =>
    screen.getByRole<HTMLInputElement>("textbox", { name: "Ação combinada" });
  const change = (value: string) =>
    fireEvent.change(action(), { target: { value } });
  const open = () =>
    fireEvent.click(
      screen.getByRole("button", { name: "Editar próximo passo" }),
    );
  const save = () =>
    fireEvent.click(
      screen.getByRole("button", { name: "Salvar próximo passo" }),
    );

  open();
  change("V1");
  save();
  change("V2");
  fireEvent.change(screen.getByRole("textbox", { name: "Prazo (opcional)" }), {
    target: { value: "2026-12-20" },
  });
  await act(async () => finish[0]({ ok: true, revision: "new-revision" }));
  expect(action().value).toBe("V2");
  expect(
    screen.getByRole<HTMLInputElement>("textbox", { name: "Prazo (opcional)" })
      .value,
  ).toBe("2026-12-20");
  expect(onSave).toHaveBeenCalledExactlyOnceWith({
    text: "V1",
    dueDate: null,
    completed: false,
  });

  save();
  expect(onSave.mock.lastCall?.[0]).toMatchObject({
    text: "V2",
    revision: "new-revision",
  });
  fireEvent.click(screen.getByRole("button", { name: "Cancelar edição" }));
  open();
  change("Nova edição");
  await act(async () => finish[1]({ ok: true }));
  expect(action().value).toBe("Nova edição");

  save();
  await act(async () => finish[2](undefined));
  expect(action().value).toBe("Nova edição");

  save();
  await act(async () => finish[3]({ ok: true }));
  expect(screen.queryByRole("textbox", { name: "Ação combinada" })).toBeNull();
});

it("edita até três ações e abre duas reuniões sem misturar ações antigas e novas", () => {
  const first = { text: "Rever orçamento", dueDate: null, completed: false };
  const extra = {
    text: "Separar extrato",
    dueDate: "2026-12-20",
    completed: true,
    responsible: "client" as const,
  };
  const onSave = vi.fn().mockResolvedValue(false);
  render(
    <PlannerFollowUp
      next={first}
      history={[
        {
          id: "current",
          savedAt: "2026-12-16T12:00:00Z",
          summary: "Dezembro",
          nextAction: { ...first, additional: [extra] },
        },
        {
          id: "old",
          savedAt: "2026-11-16T12:00:00Z",
          summary: "Novembro",
          nextAction: { ...first, text: "Ação antiga" },
        },
      ]}
      busy={false}
      onSave={onSave}
    />,
  );
  const history = screen.getByRole("region", { name: "Histórico de reuniões" });
  const meetings = history.querySelectorAll("details");
  for (const meeting of meetings)
    fireEvent.click(meeting.querySelector("summary")!);
  expect(meetings[0].open).toBe(true);
  expect(meetings[1].open).toBe(true);
  expect(
    within(meetings[0]).getByText(/Ação 2: Separar extrato.*Cliente/),
  ).toBeTruthy();
  expect(
    within(meetings[1]).getByText(/Próximo passo: Ação antiga/),
  ).toBeTruthy();
  expect(within(meetings[1]).queryByText(/Separar extrato/)).toBeNull();

  fireEvent.click(screen.getByRole("button", { name: "Editar próximo passo" }));
  const add = () =>
    fireEvent.click(
      screen.getByRole("button", { name: "Adicionar outra ação" }),
    );
  add();
  add();
  expect(
    screen.queryByRole("button", { name: "Adicionar outra ação" }),
  ).toBeNull();
  fireEvent.change(screen.getByLabelText("Ação combinada 2"), {
    target: { value: "Acertar prazo" },
  });
  fireEvent.change(screen.getByLabelText("Ação combinada 3"), {
    target: { value: "Checar meta" },
  });
  fireEvent.change(
    screen.getByLabelText("Responsável pela ação 2 (opcional)"),
    { target: { value: "both" } },
  );
  fireEvent.click(
    screen.getByRole("button", { name: "Salvar próximos passos" }),
  );
  expect(onSave).toHaveBeenCalledWith({
    ...first,
    additional: [
      {
        text: "Acertar prazo",
        dueDate: null,
        completed: false,
        responsible: "both",
      },
      { text: "Checar meta", dueDate: null, completed: false },
    ],
  });
});

it("preserva dados e permite concluir, reabrir e retirar ações individuais", () => {
  const next = {
    text: "Plano atual",
    dueDate: "2026-12-20",
    completed: false,
    responsible: "planner" as const,
    revision: "private-revision",
    additional: [
      { text: "Confirmar data", dueDate: null, completed: false },
      {
        text: "Preparar extrato",
        dueDate: "2026-12-22",
        completed: true,
        responsible: "client" as const,
      },
    ],
  };
  const onSave = vi.fn().mockResolvedValue(false);
  render(
    <PlannerFollowUp
      next={next}
      busy={false}
      history={[
        {
          id: "new",
          savedAt: "2026-12-01T15:00:00Z",
          summary: "Atual",
          nextAction: next,
        },
      ]}
      onSave={onSave}
    />,
  );
  expect(
    screen.getByText("Responsável: Planejador", { exact: true }),
  ).toBeTruthy();
  expect(
    screen.getByText(/Próximo passo: Plano atual.*Planejador/),
  ).toBeTruthy();
  expect(screen.getByText(/Ação 2: Confirmar data.*Pendente/)).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Concluir ação 2" }));
  expect(onSave).toHaveBeenLastCalledWith({
    ...next,
    additional: [
      { ...next.additional[0], completed: true },
      next.additional[1],
    ],
  });
  fireEvent.click(screen.getByRole("button", { name: "Reabrir ação 3" }));
  expect(onSave).toHaveBeenLastCalledWith({
    ...next,
    additional: [
      next.additional[0],
      { ...next.additional[1], completed: false },
    ],
  });
  fireEvent.click(screen.getByRole("button", { name: "Editar próximo passo" }));
  fireEvent.change(screen.getByLabelText("Responsável (opcional)"), {
    target: { value: "" },
  });
  fireEvent.change(screen.getByLabelText("Prazo da ação 3 (opcional)"), {
    target: { value: "" },
  });
  fireEvent.change(screen.getByLabelText("Prazo da ação 3 (opcional)"), {
    target: { value: "2026-12-23" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Remover ação 2" }));
  fireEvent.click(
    screen.getByRole("button", { name: "Salvar próximos passos" }),
  );
  expect(onSave).toHaveBeenLastCalledWith({
    ...next,
    responsible: null,
    additional: [{ ...next.additional[1], dueDate: "2026-12-23" }],
  });
});

it("não troca a versão do formulário quando a resposta antiga não traz revisão", async () => {
  let finish!: (value: unknown) => void;
  const onSave = vi.fn(
    (_action: unknown) =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  render(
    <PlannerFollowUp
      next={{
        text: "Original",
        dueDate: null,
        completed: false,
        revision: "v1",
      }}
      history={[]}
      busy={false}
      onSave={onSave}
    />,
  );
  const click = (name: string) =>
    fireEvent.click(screen.getByRole("button", { name }));
  const input = () =>
    screen.getByRole<HTMLInputElement>("textbox", { name: "Ação combinada" });
  click("Editar próximo passo");
  click("Salvar próximo passo");
  fireEvent.change(input(), { target: { value: "Nova versão local" } });
  await act(async () => finish({ ok: true }));
  expect(input().value).toBe("Nova versão local");
  click("Salvar próximo passo");
  expect(onSave.mock.lastCall?.[0]).toMatchObject({
    text: "Nova versão local",
    revision: "v1",
  });
});
