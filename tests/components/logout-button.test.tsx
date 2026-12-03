// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LogoutButton } from "@/components/logout-button";

const actions = vi.hoisted(() => ({ push: vi.fn(), clear: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: actions.push }),
}));
vi.mock("@tanstack/react-query", () => ({
  useQueryClient: () => ({ clear: actions.clear }),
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
