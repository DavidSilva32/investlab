import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { config, proxy } from "../src/proxy";

describe("optimistic authentication proxy", () => {
  it("excludes static assets without excluding application pages or APIs", () => {
    const matcher = config.matcher[0];
    const matcherPathPattern = new RegExp(`^${matcher.slice(1)}`);
    expect(
      matcherPathPattern.test("images/investlab-assistant-mascot.png"),
    ).toBe(false);
    expect(
      matcherPathPattern.test("images/investlab-assistant-robot.svg"),
    ).toBe(false);
    expect(matcherPathPattern.test("portfolio")).toBe(true);
    expect(matcherPathPattern.test("api/portfolio/objectives")).toBe(true);
  });

  it("serves the anonymous landing, redirects private navigation, and rejects APIs without a session", () => {
    expect(proxy(new NextRequest("http://test/")).status).toBe(200);
    for (const path of ["/carteira", "/ajuda", "/privacidade-conta"]) {
      const response = proxy(new NextRequest(`http://test${path}`));
      expect(response.headers.get("location")).toContain("/entrar");
      expect(response.headers.get("cache-control")).toBe("no-store");
    }
    const response = proxy(new NextRequest("http://test/api/screener"));
    expect(response.status).toBe(401);
    expect(response.headers.get("cache-control")).toBe("no-store");
  });

  it("allows public auth links and requests carrying a Better Auth session cookie", () => {
    for (const path of [
      "/",
      "/apresentacao",
      "/demonstracao",
      "/robots.txt",
      "/sitemap.xml",
      "/cadastro",
      "/entrar",
      "/login",
      "/convite/some-token",
      "/invite/some-token",
      "/redefinir-senha/some-token",
      "/reset-password/some-token",
    ]) {
      expect(proxy(new NextRequest(`http://test${path}`)).status).toBe(200);
    }
    for (const path of [
      "/termos-de-uso",
      "/privacidade",
      "/cookies",
      "/mcp",
      "/docs/api",
      "/api/openapi.json",
      "/api/auth/public-signup",
      "/mcp/consent",
      "/.well-known/oauth-authorization-server",
      "/.well-known/oauth-protected-resource/api/mcp",
      "/api/auth/oauth2/authorize",
      "/api/auth/.well-known/oauth-authorization-server",
      "/api/mcp",
    ]) {
      expect(proxy(new NextRequest(`http://test${path}`)).status).toBe(200);
    }
    expect(
      proxy(new NextRequest("http://test/api/mcp/.well-known/unrecognized"))
        .status,
    ).toBe(401);
    expect(
      proxy(
        new NextRequest("http://test/", {
          headers: { cookie: "better-auth.session_token=opaque" },
        }),
      ).status,
    ).toBe(200);
  });

  it("keeps Better Auth signup private while the guarded public registration endpoint stays reachable", () => {
    expect(
      proxy(
        new NextRequest("http://test/api/auth/sign-up/email", {
          method: "POST",
        }),
      ).status,
    ).toBe(401);
    expect(
      proxy(
        new NextRequest("http://test/api/auth/invitations/activate", {
          method: "POST",
        }),
      ).status,
    ).toBe(200);
    expect(
      proxy(
        new NextRequest("http://test/api/auth/public-signup", {
          method: "POST",
        }),
      ).status,
    ).toBe(200);
  });

  it("delegates only the exact weekly stock fundamentals cron path to route authentication", () => {
    const path = "/api/cron/weekly-screener-sync/stock-fundamentals";
    expect(
      proxy(new NextRequest(`http://test${path}`)).headers.get(
        "x-middleware-next",
      ),
    ).toBe("1");
    for (const neighboringPath of [`${path}-extra`, `${path}/extra`]) {
      const response = proxy(
        new NextRequest(`http://test${neighboringPath}`, {
          headers: { authorization: "Bearer test-cron-authorization" },
        }),
      );
      expect(response.status).toBe(401);
      expect(response.headers.get("x-middleware-next")).toBeNull();
    }
  });

  it("leaves login visibility to the server layout and allows public reset links", () => {
    expect(
      proxy(
        new NextRequest("http://test/entrar", {
          headers: { cookie: "better-auth.session_token=opaque" },
        }),
      ).status,
    ).toBe(200);
    expect(
      proxy(new NextRequest("http://test/redefinir-senha/token")).status,
    ).toBe(200);
    for (const task of ["fundamentals", "market"]) {
      expect(
        proxy(
          new NextRequest(`http://test/api/cron/weekly-screener-sync/${task}`, {
            method: "GET",
          }),
        ).status,
      ).toBe(200);
    }
    expect(
      proxy(
        new NextRequest("http://test/api/cron/weekly-screener-sync/unknown", {
          method: "GET",
        }),
      ).status,
    ).toBe(401);
  });
});

it("serves only the published landing media without making other videos public", () => {
  for (const file of [
    "visita-investlab.mp4",
    "visita-investlab.pt-BR.vtt",
    "visita-investlab.webp",
    "quanto-sobrou.mp4",
    "quanto-sobrou.pt-BR.vtt",
    "quanto-sobrou.webp",
    "reserva-emergencia.mp4",
    "reserva-emergencia.pt-BR.vtt",
    "reserva-emergencia.webp",
  ]) {
    expect(proxy(new NextRequest(`http://test/videos/${file}`)).status).toBe(
      200,
    );
  }
  for (const file of ["fixed_income.mp4", "quanto-sobrou-extra.mp4"]) {
    expect(
      proxy(new NextRequest(`http://test/videos/${file}`)).headers.get(
        "location",
      ),
    ).toContain("/entrar");
  }
});
