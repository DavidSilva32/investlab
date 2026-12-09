// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    ...props
  }: React.AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("@/backend/services/admin-support-view.service", () => ({
  readAdminSupportViewToken: vi.fn(() => null),
}));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`redirect:${url}`);
  },
}));
vi.mock("@/infrastructure/auth/authorization", () => ({
  getAuthenticatedUser: vi.fn(),
}));

import { readAdminSupportViewToken } from "@/backend/services/admin-support-view.service";
import { getAuthenticatedUser } from "@/infrastructure/auth/authorization";
import { PrivacyCenter } from "@/app/(private)/_components/privacy-center";
import PrivacyCenterPage from "@/app/(private)/privacidade-conta/page";
import * as apiClient from "@/lib/api-client";
import { COOKIE_CONSENT_OPEN_EVENT } from "@/lib/cookie-consent";

function renderPrivacyCenter() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <PrivacyCenter />
    </QueryClientProvider>,
  );
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("PrivacyCenter", () => {
  it("offers a contextual action to review the cookie choice", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(
          Response.json({ currentTermsVersion: null, termsAcceptances: [] }),
        ),
    );
    const user = userEvent.setup();
    const dispatchSpy = vi.spyOn(window, "dispatchEvent");
    renderPrivacyCenter();

    await user.click(
      screen.getByRole("button", {
        name: "Rever preferências de cookies",
      }),
    );

    expect(dispatchSpy).toHaveBeenCalledWith(
      expect.objectContaining({ type: COOKIE_CONSENT_OPEN_EVENT }),
    );
  });

  it("shows the authenticated user's recorded acceptance and document links", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      Response.json({
        currentTermsVersion: null,
        termsAcceptances: [
          {
            termsVersion: "rascunho-2026-10-17.1",
            acceptedAt: "2026-10-17T12:00:00.000Z",
          },
        ],
      }),
    );
    vi.stubGlobal("fetch", fetchMock);
    renderPrivacyCenter();

    expect(
      screen.getByRole("heading", { name: "Privacidade e dados" }),
    ).toBeTruthy();
    expect(
      screen.getByText(
        "O InvestLab ainda não registra solicitações por esta página.",
      ),
    ).toBeTruthy();
    expect(screen.getByText(/Se você recebeu um convite/)).toBeTruthy();
    await waitFor(() =>
      expect(screen.getByText(/versão rascunho-2026-10-17.1/)).toBeTruthy(),
    );
    expect(screen.getByText(/Aceitos em/)).toBeTruthy();
    expect(
      screen.getByRole("link", { name: "Termos de Uso" }).getAttribute("href"),
    ).toBe("/termos-de-uso");
    expect(
      screen
        .getByRole("link", { name: "Política de Privacidade" })
        .getAttribute("href"),
    ).toBe("/privacidade");
    expect(
      screen
        .getByRole("link", { name: "Política de Cookies" })
        .getAttribute("href"),
    ).toBe("/cookies");
    expect(
      screen.getByRole("navigation", { name: "Documentos de privacidade" }),
    ).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledWith("/api/privacy/terms-acceptances");
  });

  it("explains that existing accounts without a record are not backfilled", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(
          Response.json({ currentTermsVersion: "v2", termsAcceptances: [] }),
        ),
    );
    renderPrivacyCenter();

    await waitFor(() =>
      expect(
        screen.getByText(
          /o histórico não é presumido nem preenchido retroativamente/,
        ),
      ).toBeTruthy(),
    );
  });

  it("shows an inline error and retry action when the history cannot load", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(
          Response.json({ message: "Falha de leitura." }, { status: 500 }),
        ),
    );
    renderPrivacyCenter();

    await waitFor(() =>
      expect(screen.getByRole("alert").textContent).toContain(
        "Falha de leitura.",
      ),
    );
    expect(
      screen.getByRole("button", { name: /Tentar novamente/ }),
    ).toBeTruthy();
  });

  it("retries loading the acceptance history and replaces the error on success", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        Response.json({ message: "Falha de leitura." }, { status: 500 }),
      )
      .mockResolvedValueOnce(
        Response.json({
          currentTermsVersion: "v2",
          termsAcceptances: [
            { termsVersion: "v1", acceptedAt: "2026-10-17T12:00:00.000Z" },
          ],
        }),
      );
    vi.stubGlobal("fetch", fetchMock);
    const user = userEvent.setup();
    renderPrivacyCenter();

    await waitFor(() =>
      expect(screen.getByRole("alert").textContent).toContain(
        "Falha de leitura.",
      ),
    );
    await user.click(screen.getByRole("button", { name: /Tentar novamente/ }));

    await waitFor(() => expect(screen.getByText(/versão v1/)).toBeTruthy());
    expect(screen.queryByRole("alert")).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("uses a safe fallback when the query rejects a non-Error value", async () => {
    vi.spyOn(apiClient, "apiRequest").mockRejectedValue("internal detail");
    renderPrivacyCenter();

    await waitFor(() =>
      expect(screen.getByRole("alert").textContent).toContain(
        "Não foi possível carregar o histórico de aceite.",
      ),
    );
    expect(screen.getByRole("alert").textContent).not.toContain(
      "internal detail",
    );
  });

  it("shows the raw timestamp when the server returns an invalid date", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        Response.json({
          currentTermsVersion: "v2",
          termsAcceptances: [{ termsVersion: "v2", acceptedAt: "not-a-date" }],
        }),
      ),
    );
    renderPrivacyCenter();

    await waitFor(() =>
      expect(screen.getByText("Aceitos em not-a-date")).toBeTruthy(),
    );
  });

  it("does not expose the configured channel without a validated session", async () => {
    vi.stubEnv("PRIVACY_SUPPORT_WHATSAPP_NUMBER", "447700900123");
    vi.mocked(getAuthenticatedUser).mockResolvedValueOnce(null);
    await expect(PrivacyCenterPage()).rejects.toThrow("redirect:/entrar");
  });

  it("offers authenticated help with a fixed message and no sensitive input", async () => {
    vi.stubEnv("PRIVACY_SUPPORT_WHATSAPP_NUMBER", "447700900123");
    vi.mocked(getAuthenticatedUser).mockResolvedValueOnce({
      id: "fake-owner",
    } as never);
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(
          Response.json({ currentTermsVersion: null, termsAcceptances: [] }),
        ),
    );
    const page = await PrivacyCenterPage();
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false, gcTime: 0 } },
    });
    render(
      <QueryClientProvider client={queryClient}>{page}</QueryClientProvider>,
    );
    expect(screen.getByRole("main")).toBeTruthy();
    const help = screen.getByRole("link", {
      name: "Pedir ajuda pelo WhatsApp",
    });
    const href = new URL(help.getAttribute("href")!);
    expect(href.origin).toBe("https://wa.me");
    expect(href.pathname).toBe("/447700900123");
    expect([...href.searchParams.entries()]).toEqual([
      ["text", "Olá, preciso de ajuda com privacidade e dados no InvestLab."],
    ]);
    expect(help.getAttribute("target")).toBe("_blank");
    expect(help.getAttribute("rel")).toBe("noopener noreferrer");
    expect(screen.getByText(/Não envie senha, token, extrato/)).toBeTruthy();
    expect(
      screen.getByRole("textbox", { name: "Código recebido" }),
    ).toBeTruthy();
    expect(screen.queryByText(/Se você recebeu um convite/)).toBeNull();
  });

  it("withholds the private contact when the admin is viewing another account", async () => {
    vi.stubEnv("PRIVACY_SUPPORT_WHATSAPP_NUMBER", "447700900123");
    vi.mocked(getAuthenticatedUser).mockResolvedValueOnce({
      id: "fixture-admin",
      role: "ADMIN",
    } as never);
    vi.mocked(readAdminSupportViewToken).mockReturnValueOnce(
      "fake-support-view",
    );
    const page = await PrivacyCenterPage();
    expect(page.props.supportUrl).toBeNull();
    expect(page.props.children).toBe(false);
  });

  it.each([
    "",
    "https://invalid.example",
    "0447700900123",
    "447700900123?text=example",
    "447700900123\n",
  ])(
    "provides honest guidance and no broken link with unavailable configuration (%s)",
    async (value) => {
      vi.stubEnv("PRIVACY_SUPPORT_WHATSAPP_NUMBER", value);
      vi.mocked(getAuthenticatedUser).mockResolvedValueOnce({
        id: "fake-owner",
      } as never);
      const page = await PrivacyCenterPage();
      expect(page.props.supportUrl).toBeNull();
    },
  );
});
