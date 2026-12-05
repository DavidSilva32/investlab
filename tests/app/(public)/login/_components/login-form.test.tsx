// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { LoginForm } from "@/app/(public)/login/_components/login-form";
import { LogoutButton } from "@/components/logout-button";
import { QueryClientWrapper } from "../../../../utils/query-client-wrapper";

const push = vi.hoisted(() => vi.fn());
const supportUrl =
  "https://wa.me/5521986721163?text=Ol%C3%A1%2C%20preciso%20de%20ajuda";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

describe("login form", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    push.mockClear();
  });

  it("uses the available public-layout height instead of another full viewport", () => {
    const { container } = render(<LoginForm supportWhatsAppUrl={supportUrl} />);

    expect(container.querySelector("main")?.className).toContain(
      "min-h-[calc(100dvh-16rem)]",
    );
  });

  it("validates the e-mail format before requesting login", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    render(<LoginForm supportWhatsAppUrl={supportUrl} />);

    fireEvent.change(screen.getByLabelText("E-mail"), {
      target: { value: "invalido" },
    });
    fireEvent.submit(
      screen.getByRole("button", { name: "Entrar" }).closest("form")!,
    );

    expect(await screen.findByText("Informe um e-mail válido.")).toBeTruthy();
    expect(fetch).not.toHaveBeenCalled();
  });

  it("keeps the generic credentials error visible and preserves the email for retry", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce(
          Response.json({ message: "Unsafe provider detail" }, { status: 401 }),
        )
        .mockResolvedValueOnce(Response.json({ ok: true })),
    );
    render(<LoginForm supportWhatsAppUrl={supportUrl} />);

    fireEvent.change(screen.getByLabelText("E-mail"), {
      target: { value: "usuario@exemplo.com" },
    });
    fireEvent.change(screen.getByLabelText("Senha"), {
      target: { value: "senha" },
    });
    fireEvent.submit(
      screen.getByRole("button", { name: "Entrar" }).closest("form")!,
    );

    const error = await screen.findByRole("alert");
    expect(error.textContent).toBe("E-mail ou senha incorretos.");
    expect(document.activeElement).toBe(error);
    expect(screen.getAllByRole("alert")).toHaveLength(1);
    expect((screen.getByLabelText("E-mail") as HTMLInputElement).value).toBe(
      "usuario@exemplo.com",
    );
    const button = screen.getByRole("button", { name: "Entrar" });
    fireEvent.submit(button.closest("form")!);
    await vi.waitFor(() => expect(push).toHaveBeenCalledWith("/dashboard"));
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("handles missing form fields and a response without a message", async () => {
    const fetch = vi.fn().mockResolvedValue({
      ok: false,
      json: async () => ({}),
    });
    vi.stubGlobal("fetch", fetch);
    render(<LoginForm supportWhatsAppUrl={supportUrl} />);

    const form = screen
      .getByRole("button", { name: "Entrar" })
      .closest("form")!;
    screen.getByLabelText("E-mail").remove();
    fireEvent.submit(form);

    expect(await screen.findByText("Informe um e-mail válido.")).toBeTruthy();

    cleanup();
    render(<LoginForm supportWhatsAppUrl={supportUrl} />);
    fireEvent.change(screen.getByLabelText("E-mail"), {
      target: { value: "usuario@exemplo.com" },
    });
    screen.getByLabelText("Senha").remove();
    fireEvent.submit(
      screen.getByRole("button", { name: "Entrar" }).closest("form")!,
    );

    expect((await screen.findByRole("alert")).textContent).toBe(
      "Não foi possível concluir o login.",
    );
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("redirects after login and logout", async () => {
    const assign = vi.fn();
    Object.defineProperty(window, "location", {
      value: { assign },
      configurable: true,
    });
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({ ok: true, json: async () => ({}) }),
    );
    render(<LoginForm supportWhatsAppUrl={supportUrl} />);

    fireEvent.change(screen.getByLabelText("E-mail"), {
      target: { value: "usuario@exemplo.com" },
    });
    fireEvent.submit(
      screen.getByRole("button", { name: "Entrar" }).closest("form")!,
    );

    await vi.waitFor(() => expect(push).toHaveBeenCalledWith("/dashboard"));
    render(
      <QueryClientWrapper>
        <LogoutButton />
      </QueryClientWrapper>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Sair" }));
    await vi.waitFor(() => expect(push).toHaveBeenCalledWith("/entrar"));
  });

  it("waits for the authenticator or recovery code before redirecting", async () => {
    push.mockClear();
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(Response.json({ requiresAuthenticator: true }))
      .mockResolvedValueOnce(
        Response.json({ message: "Código incorreto." }, { status: 401 }),
      )
      .mockResolvedValueOnce(Response.json({ ok: true }));
    vi.stubGlobal("fetch", fetch);
    render(<LoginForm supportWhatsAppUrl={supportUrl} />);
    fireEvent.change(screen.getByLabelText("E-mail"), {
      target: { value: "usuario@exemplo.com" },
    });
    fireEvent.change(screen.getByLabelText("Senha"), {
      target: { value: "senha" },
    });
    fireEvent.submit(
      screen.getByRole("button", { name: "Entrar" }).closest("form")!,
    );

    const firstCode = await screen.findByLabelText("Código do aplicativo");
    await vi.waitFor(() => expect(document.activeElement).toBe(firstCode));
    expect(screen.queryByLabelText("Senha")).toBeNull();
    expect(push).not.toHaveBeenCalled();
    fireEvent.change(firstCode, { target: { value: "123456" } });
    fireEvent.submit(
      screen.getByRole("button", { name: "Confirmar código" }).closest("form")!,
    );
    expect((await screen.findByRole("alert")).textContent).toBe(
      "Código incorreto.",
    );
    expect(push).not.toHaveBeenCalled();

    fireEvent.click(
      screen.getByRole("button", { name: "Usar código de recuperação" }),
    );
    const recovery = screen.getByLabelText("Código de recuperação");
    await vi.waitFor(() => expect(document.activeElement).toBe(recovery));
    fireEvent.change(recovery, { target: { value: "abcde-f1234" } });
    fireEvent.submit(
      screen.getByRole("button", { name: "Confirmar código" }).closest("form")!,
    );
    await vi.waitFor(() => expect(push).toHaveBeenCalledWith("/dashboard"));
    expect(fetch).toHaveBeenLastCalledWith(
      "/api/auth/confirm-authenticator",
      expect.objectContaining({
        body: JSON.stringify({ code: "abcde-f1234", method: "recovery" }),
      }),
    );
  });

  it("explains the MCP login and returns to its consent callback", async () => {
    const callbackURL = "/mcp/consent?scope=mcp%3Aread&state=signed";
    const assign = vi.fn();
    vi.stubGlobal("location", { assign });
    push.mockClear();
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({ ok: true, json: async () => ({}) }),
    );
    render(
      <LoginForm
        mcpCallbackURL={callbackURL}
        supportWhatsAppUrl={supportUrl}
      />,
    );

    expect(
      screen.getByText("Entre para conectar ao MCP do InvestLab"),
    ).toBeTruthy();
    expect(
      screen.getByText(
        "Após entrar, você voltará para revisar e autorizar o acesso.",
      ),
    ).toBeTruthy();
    fireEvent.change(screen.getByLabelText("E-mail"), {
      target: { value: "usuario@exemplo.com" },
    });
    fireEvent.change(screen.getByLabelText("Senha"), {
      target: { value: "senha" },
    });
    fireEvent.submit(
      screen.getByRole("button", { name: "Entrar" }).closest("form")!,
    );

    await vi.waitFor(() => expect(assign).toHaveBeenCalledWith(callbackURL));
    expect(push).not.toHaveBeenCalled();
  });

  it("shows a safe error when the login request cannot be completed", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("network")));
    render(<LoginForm supportWhatsAppUrl={supportUrl} />);

    fireEvent.change(screen.getByLabelText("E-mail"), {
      target: { value: "usuario@exemplo.com" },
    });
    fireEvent.submit(
      screen.getByRole("button", { name: "Entrar" }).closest("form")!,
    );

    expect((await screen.findByRole("alert")).textContent).toBe(
      "Não foi possível concluir o login.",
    );
  });

  it("keeps the temporary unavailability message from the API inline", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        Response.json(
          {
            message: "O login está temporariamente indisponível.",
          },
          { status: 503 },
        ),
      ),
    );
    render(<LoginForm supportWhatsAppUrl={supportUrl} />);
    fireEvent.change(screen.getByLabelText("E-mail"), {
      target: { value: "usuario@exemplo.com" },
    });
    fireEvent.submit(
      screen.getByRole("button", { name: "Entrar" }).closest("form")!,
    );
    expect((await screen.findByRole("alert")).textContent).toBe(
      "O login está temporariamente indisponível.",
    );
    expect(push).not.toHaveBeenCalled();
  });

  it("shows a pending state while the login request is in progress", async () => {
    let completeRequest: ((response: Response) => void) | undefined;
    vi.stubGlobal(
      "fetch",
      vi.fn(
        () =>
          new Promise<Response>((resolve) => {
            completeRequest = resolve;
          }),
      ),
    );
    render(<LoginForm supportWhatsAppUrl={supportUrl} />);
    fireEvent.change(screen.getByLabelText("E-mail"), {
      target: { value: "usuario@exemplo.com" },
    });
    fireEvent.change(screen.getByLabelText("Senha"), {
      target: { value: "senha" },
    });
    fireEvent.submit(
      screen.getByRole("button", { name: "Entrar" }).closest("form")!,
    );

    expect(
      screen
        .getByRole("button", { name: "Entrando..." })
        .hasAttribute("disabled"),
    ).toBe(true);
    completeRequest?.(Response.json({ ok: true }));
    await vi.waitFor(() => expect(push).toHaveBeenCalledWith("/dashboard"));
  });

  it("preserves password visibility and offers verified WhatsApp support", async () => {
    render(<LoginForm supportWhatsAppUrl={supportUrl} />);
    const password = screen.getByLabelText("Senha");
    expect((password as HTMLInputElement).type).toBe("password");
    fireEvent.click(screen.getByRole("button", { name: "Mostrar senha" }));
    expect((password as HTMLInputElement).type).toBe("text");

    fireEvent.click(
      screen.getByRole("button", { name: "Esqueceu sua senha?" }),
    );
    expect(
      screen.getByText(/verificar sua identidade por um canal confiável/),
    ).toBeTruthy();
    expect(
      screen.getByText(/Nunca envie sua senha pelo WhatsApp/),
    ).toBeTruthy();
    const supportLink = screen.getByRole("link", {
      name: "Falar com o suporte pelo WhatsApp",
    });
    expect(supportLink.getAttribute("href")).toBe(supportUrl);
    expect(supportLink.getAttribute("target")).toBe("_blank");
    expect(decodeURIComponent(supportUrl)).not.toContain("usuario@exemplo.com");
  });

  it("shows safe instructions and no broken button when support is missing", async () => {
    render(<LoginForm supportWhatsAppUrl={null} />);
    fireEvent.click(
      screen.getByRole("button", { name: "Esqueceu sua senha?" }),
    );

    expect(
      screen.getByText(/WhatsApp de suporte ainda não está configurado/),
    ).toBeTruthy();
    expect(
      screen.queryByRole("link", { name: "Falar com o suporte pelo WhatsApp" }),
    ).toBeNull();
  });
});

describe("returning from the authenticator step", () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("allows returning to the password without completing the challenge", async () => {
    push.mockClear();
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(Response.json({ requiresAuthenticator: true }))
      .mockRejectedValueOnce(new Error("connection fixture"));
    vi.stubGlobal("fetch", fetch);
    render(<LoginForm supportWhatsAppUrl={null} />);
    fireEvent.change(screen.getByLabelText("E-mail"), {
      target: { value: "fixture@example.test" },
    });
    fireEvent.submit(
      screen.getByRole("button", { name: "Entrar" }).closest("form")!,
    );
    const code = await screen.findByLabelText("Código do aplicativo");
    const form = screen
      .getByRole("button", { name: "Confirmar código" })
      .closest("form")!;
    code.remove();
    fireEvent.submit(form);
    expect((await screen.findByRole("alert")).textContent).toBe(
      "Não foi possível confirmar o código. Tente de novo.",
    );
    expect(fetch.mock.calls[1][1].body).toBe(
      JSON.stringify({ code: "", method: "totp" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Voltar ao login" }));
    expect(screen.getByLabelText("Senha")).toBeTruthy();
    expect(push).not.toHaveBeenCalled();
  });
});
