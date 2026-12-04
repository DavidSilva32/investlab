// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, it, vi } from "vitest";
import { NetworkConnectionNotice } from "@/components/network-connection-notice";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it("announces loss of connection without focusing the notice and clears it on reconnect", () => {
  const online = vi.spyOn(navigator, "onLine", "get").mockReturnValue(true);
  const remove = vi.spyOn(window, "removeEventListener");
  const { unmount } = render(
    <>
      <NetworkConnectionNotice />
      <input aria-label="Descrição" defaultValue="Compra de exemplo" />
    </>,
  );
  const region = screen.getByRole("status");
  const input = screen.getByRole("textbox");
  input.focus();
  expect(region.textContent).toBe("");
  expect(region.getAttribute("aria-live")).toBe("polite");
  expect(region.getAttribute("aria-atomic")).toBe("true");

  act(() => {
    online.mockReturnValue(false);
    window.dispatchEvent(new Event("offline"));
  });
  expect(region.textContent).toBe("Sem conexão com a internet");
  expect(document.activeElement).toBe(input);
  expect(screen.getByDisplayValue("Compra de exemplo")).toBe(input);

  act(() => {
    online.mockReturnValue(true);
    window.dispatchEvent(new Event("online"));
  });
  expect(region.textContent).toBe("");
  expect(document.activeElement).toBe(input);
  unmount();
  expect(remove).toHaveBeenCalledWith("online", expect.any(Function));
  expect(remove).toHaveBeenCalledWith("offline", expect.any(Function));
});

it("reads the existing offline state when a dialog opens", () => {
  vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
  render(<NetworkConnectionNotice withinDialog />);
  expect(screen.getByRole("status").textContent).toBe(
    "Sem conexão com a internet",
  );
  expect(
    screen
      .getByRole("status")
      .querySelector("svg")
      ?.getAttribute("aria-hidden"),
  ).toBe("true");
});

it("keeps the server markup neutral until the browser can report its connection", () => {
  vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
  expect(renderToStaticMarkup(<NetworkConnectionNotice />)).not.toContain(
    "Sem conexão com a internet",
  );
});
