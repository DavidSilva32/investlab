// @vitest-environment jsdom
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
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
    () => new Promise<unknown>((resolve) => finish.push(resolve)),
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
  await act(async () => finish[0]({ ok: true }));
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

