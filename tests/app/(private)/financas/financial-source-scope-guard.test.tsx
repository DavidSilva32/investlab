// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import { FinancialSourceScopePanel } from "@/app/(private)/financas/_components/financial-source-scope";
import { QueryClientWrapper } from "../../../utils/query-client-wrapper";

const capture = vi.hoisted(() => ({
  enabled: false,
  callback: undefined as (() => void) | undefined,
}));

function record(type: unknown, props: unknown) {
  if (type !== "button" || !props || typeof props !== "object") return;
  const { children, onClick } = props as {
    children?: string;
    onClick?: () => void;
  };
  if (capture.enabled && children === "Salvar declaração do mês")
    capture.callback = onClick;
}

vi.mock("react/jsx-dev-runtime", async (load) => {
  const real = await load<typeof import("react/jsx-dev-runtime")>();
  return {
    ...real,
    jsxDEV: (...args: Parameters<typeof real.jsxDEV>) => {
      record(args[0], args[1]);
      return real.jsxDEV(...args);
    },
  };
});
vi.mock("react/jsx-runtime", async (load) => {
  const real = await load<typeof import("react/jsx-runtime")>();
  return {
    ...real,
    jsx: (...args: Parameters<typeof real.jsx>) => {
      record(args[0], args[1]);
      return real.jsx(...args);
    },
    jsxs: (...args: Parameters<typeof real.jsxs>) => {
      record(args[0], args[1]);
      return real.jsxs(...args);
    },
  };
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  capture.enabled = false;
  capture.callback = undefined;
});

it("the save callback itself rejects a direct invocation without a declaration", async () => {
  const request = vi.fn().mockResolvedValue(
    Response.json({
      month: "2026-11",
      sources: [],
      revision: "fiction",
      declaration: { state: "absent" },
    }),
  );
  vi.stubGlobal("fetch", request);
  capture.enabled = true;
  render(<FinancialSourceScopePanel month="2026-11" owner="own" />, {
    wrapper: QueryClientWrapper,
  });
  await userEvent.click(
    screen.getByRole("button", { name: "Ver contas e cartões do mês" }),
  );
  const save = await screen.findByRole("button", {
    name: "Salvar declaração do mês",
  });
  expect(save).toHaveProperty("disabled", true);
  expect(capture.callback).toBeTypeOf("function");

  // Simulate a consumer invoking the callback independently of the native
  // disabled button. The UI guard must still prevent a write.
  act(() => capture.callback?.());
  expect(request).toHaveBeenCalledTimes(1);
});
