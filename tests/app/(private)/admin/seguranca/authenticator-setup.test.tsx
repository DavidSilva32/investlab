// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AuthenticatorSetup } from "@/app/(private)/admin/seguranca/_components/authenticator-setup";

describe("AuthenticatorSetup", () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("does not ask for credentials again once enabled", () => {
    render(<AuthenticatorSetup enabled />);
    expect(screen.getByRole("status").textContent).toBe(
      "Aplicativo autenticador ativo.",
    );
    expect(screen.queryByLabelText("Sua senha")).toBeNull();
  });

  it("shows recovery codes only after confirming a valid code", async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(
        Response.json({
          key: "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567",
          recoveryCodes: ["ABCde-12345"],
        }),
      )
      .mockResolvedValueOnce(
        Response.json(
          { message: "Confira o código no seu aplicativo." },
          { status: 400 },
        ),
      )
      .mockResolvedValueOnce(Response.json({ ok: true }));
    vi.stubGlobal("fetch", fetch);
    render(<AuthenticatorSetup enabled={false} />);
    fireEvent.change(screen.getByLabelText("Sua senha"), {
      target: { value: "Synthetic-fixture" },
    });
    fireEvent.submit(
      screen
        .getByRole("button", { name: "Começar configuração" })
        .closest("form")!,
    );
    const code = await screen.findByLabelText("Código do aplicativo");
    await vi.waitFor(() => expect(document.activeElement).toBe(code));
    expect(screen.queryByLabelText("Sua senha")).toBeNull();
    expect(screen.queryByText("ABCde-12345")).toBeNull();
    fireEvent.change(code, { target: { value: "000000" } });
    fireEvent.submit(
      screen
        .getByRole("button", { name: "Ativar autenticador" })
        .closest("form")!,
    );
    expect((await screen.findByRole("alert")).textContent).toBe(
      "Confira o código no seu aplicativo.",
    );
    expect(screen.queryByText("ABCde-12345")).toBeNull();
    fireEvent.change(code, { target: { value: "123456" } });
    fireEvent.submit(
      screen
        .getByRole("button", { name: "Ativar autenticador" })
        .closest("form")!,
    );
    const heading = await screen.findByRole("heading", {
      name: "Guarde seus códigos de recuperação",
    });
    await vi.waitFor(() => expect(document.activeElement).toBe(heading));
    expect(screen.getByText("ABCde-12345")).toBeTruthy();
    expect(screen.queryByLabelText("Chave de configuração")).toBeNull();
    expect(
      screen
        .getByRole("link", { name: "Entrar novamente" })
        .getAttribute("href"),
    ).toBe("/entrar");
  });

  it("discards the pending setup and any displayed setup key on cancel", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(
          Response.json({ key: "ABCDEF", recoveryCodes: ["ABCde-12345"] }),
        ),
    );
    render(<AuthenticatorSetup enabled={false} />);
    fireEvent.submit(
      screen
        .getByRole("button", { name: "Começar configuração" })
        .closest("form")!,
    );
    await screen.findByLabelText("Chave de configuração");
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(screen.queryByLabelText("Chave de configuração")).toBeNull();
    expect(screen.getByLabelText("Sua senha")).toBeTruthy();
  });
});

describe("authenticator setup recovery from errors", () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("keeps the password form when the setup response is incomplete or the request fails", async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(
        Response.json({ key: "ABCDEFG", recoveryCodes: ["abcde-12345", 3] }),
      )
      .mockRejectedValueOnce(new Error("connection fixture"));
    vi.stubGlobal("fetch", fetch);
    render(<AuthenticatorSetup enabled={false} />);
    const form = screen
      .getByRole("button", { name: "Começar configuração" })
      .closest("form")!;
    screen.getByLabelText("Sua senha").remove();
    fireEvent.submit(form);
    expect((await screen.findByRole("alert")).textContent).toBe(
      "Não foi possível configurar o autenticador.",
    );
    expect(fetch.mock.calls[0][1].body).toBe(
      JSON.stringify({ step: "begin", password: "" }),
    );
    fireEvent.submit(form);
    await vi.waitFor(() =>
      expect(screen.getByRole("alert").textContent).toMatch(/Tente de novo/),
    );
  });

  it("selects the setup key and never shows backup codes on a partial confirmation", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce(
          Response.json({ key: "ABCDEF", recoveryCodes: ["abcde-12345"] }),
        )
        .mockResolvedValueOnce(Response.json({ ok: false })),
    );
    render(<AuthenticatorSetup enabled={false} />);
    fireEvent.submit(
      screen
        .getByRole("button", { name: "Começar configuração" })
        .closest("form")!,
    );
    const key = await screen.findByLabelText<HTMLInputElement>(
      "Chave de configuração",
    );
    key.focus();
    expect(key.selectionEnd).toBe(key.value.length);
    const form = screen
      .getByRole("button", { name: "Ativar autenticador" })
      .closest("form")!;
    screen.getByLabelText("Código do aplicativo").remove();
    fireEvent.submit(form);
    expect((await screen.findByRole("alert")).textContent).toBe(
      "Não foi possível configurar o autenticador.",
    );
    expect(screen.queryByText("abcde-12345")).toBeNull();
  });
});
