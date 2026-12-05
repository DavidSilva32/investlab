// @vitest-environment jsdom
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LogoutButton } from "@/components/logout-button";

const actions = vi.hoisted(() => ({
  push: vi.fn(),
  clear: vi.fn(),
  error: vi.fn(),
  dismiss: vi.fn(),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: actions.push }),
}));
vi.mock("@tanstack/react-query", () => ({
  useQueryClient: () => ({ clear: actions.clear }),
}));

vi.mock("sonner", () => ({
  toast: { error: actions.error, dismiss: actions.dismiss },
}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("LogoutButton", () => {
  it("preserves the accessible label and action in the icon rail", async () => {
    const request = vi.fn().mockResolvedValue(new Response());
    vi.stubGlobal("fetch", request);
    const user = userEvent.setup();
    const view = render(<LogoutButton />);
    const button = screen.getByRole("button", { name: "Sair" });
    expect(button.hasAttribute("title")).toBe(false);
    expect(button.querySelector("span")?.className).toBe("");

    view.rerender(<LogoutButton compact />);
    expect(button.getAttribute("title")).toBe("Sair");
    expect(button.querySelector("span")?.className).toBe("sr-only");
    await user.click(button);
    expect(request).toHaveBeenCalledWith("/api/auth/logout", {
      method: "POST",
    });
    expect(actions.clear).toHaveBeenCalledOnce();
    expect(actions.push).toHaveBeenCalledWith("/entrar");
  });
});

describe("LogoutButton retry", () => {
  it.each([
    [
      "a server rejection",
      () => Promise.resolve(new Response(null, { status: 500 })),
    ],
    ["a network failure", () => Promise.reject(new Error("offline"))],
    [
      "an unexpected redirect",
      () => Promise.resolve({ ok: true, redirected: true }),
    ],
  ])(
    "keeps the current screen after %s and allows retry",
    async (_name, reject) => {
      const request = vi
        .fn()
        .mockImplementationOnce(reject)
        .mockResolvedValueOnce(new Response());
      vi.stubGlobal("fetch", request);
      const user = userEvent.setup();
      render(<LogoutButton />);
      await user.click(screen.getByRole("button", { name: "Sair" }));
      expect(actions.error).toHaveBeenCalledWith(
        "Não foi possível sair. Tente novamente.",
        { id: "logout-failed" },
      );
      expect(actions.clear).not.toHaveBeenCalled();
      expect(actions.push).not.toHaveBeenCalled();
      await user.click(screen.getByRole("button", { name: "Sair" }));
      await waitFor(() => expect(actions.push).toHaveBeenCalledWith("/entrar"));
      expect(actions.clear).toHaveBeenCalledOnce();
      expect(actions.dismiss).toHaveBeenCalledWith("logout-failed");
      expect(request).toHaveBeenCalledTimes(2);
    },
  );

  it("sends one request whilst pending including clicks in the same React batch", async () => {
    let finish!: (response: Response) => void;
    const request = vi.fn(
      () =>
        new Promise<Response>((resolve) => {
          finish = resolve;
        }),
    );
    vi.stubGlobal("fetch", request);
    const user = userEvent.setup();
    render(<LogoutButton />);
    const button = screen.getByRole("button", { name: "Sair" });
    act(() => {
      button.click();
      button.click();
    });
    expect((button as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByRole("button", { name: "Saindo..." })).toBe(button);
    await user.click(button);
    expect(request).toHaveBeenCalledOnce();
    await act(async () => finish(Response.json({ success: true })));
    expect(actions.push).toHaveBeenCalledWith("/entrar");
  });
});
