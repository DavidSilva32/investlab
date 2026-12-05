import { z } from "zod";
import { eq } from "drizzle-orm";
import { authService } from "@/backend/services/auth.service";
import { readAdminSupportViewToken } from "@/backend/services/admin-support-view.service";
import { getDatabaseClient } from "@/infrastructure/database/client";
import { authSessions } from "@/infrastructure/database/schema";

const challenge = z.discriminatedUnion("method", [
  z
    .object({
      method: z.literal("totp"),
      code: z
        .string()
        .trim()
        .regex(/^\d{6}$/),
    })
    .strict(),
  z
    .object({
      method: z.literal("recovery"),
      code: z
        .string()
        .trim()
        .regex(/^[A-Za-z0-9]{5}-[A-Za-z0-9]{5}$/),
    })
    .strict(),
]);

const reasons = z.object({ code: z.string().optional() });
const verified = z.object({
  token: z.string().min(1),
  user: z.object({ email: z.email() }),
});

function respond(message: string, status: number, headers = new Headers()) {
  headers.set("Cache-Control", "no-store");
  return Response.json({ message }, { status, headers });
}

export function isSameOriginAuthenticatorRequest(request: Request) {
  const origin = request.headers.get("origin");
  return (
    origin === new URL(request.url).origin &&
    request.headers.get("sec-fetch-site") !== "cross-site" &&
    request.headers.get("content-type")?.split(";")[0]?.trim() ===
      "application/json"
  );
}

function forwardedChallengeHeaders(response: Response) {
  const headers = new Headers({ "Cache-Control": "no-store" });
  for (const cookie of response.headers.getSetCookie()) {
    headers.append("Set-Cookie", cookie);
  }
  const retryAfter = response.headers.get("Retry-After");
  if (retryAfter && /^\d+$/.test(retryAfter))
    headers.set("Retry-After", retryAfter);
  return headers;
}

export async function confirmAuthenticator(
  request: Request,
): Promise<Response> {
  if (!isSameOriginAuthenticatorRequest(request)) {
    return respond("Solicitação não autorizada.", 403);
  }
  const input = challenge.safeParse(await request.json().catch(() => null));
  if (!input.success) return respond("Confira o formato do código.", 400);

  try {
    const { auth } = await import("@/infrastructure/auth/auth");
    const existing = await auth.api.getSession({ headers: request.headers });
    if (existing)
      return respond("Volte ao login para fazer uma nova confirmação.", 409);

    const endpoint =
      input.data.method === "totp" ? "verify-totp" : "verify-backup-code";
    const response = await callAuthenticatorProvider(request, endpoint, {
      code: input.data.code,
      trustDevice: false,
    });

    const body: unknown = await response.json().catch(() => null);
    if (!response.ok) {
      const forward = forwardedChallengeHeaders(response);
      if (response.status === 429) {
        return respond(
          "Muitas tentativas. Aguarde um pouco e tente de novo.",
          429,
          forward,
        );
      }
      const reason = reasons.safeParse(body);
      if (
        reason.success &&
        (reason.data.code === "INVALID_TWO_FACTOR_COOKIE" ||
          reason.data.code === "TOO_MANY_ATTEMPTS_REQUEST_NEW_CODE")
      ) {
        return respond(
          "A confirmação expirou. Volte ao login e tente de novo.",
          401,
          forward,
        );
      }
      if (response.status >= 500) {
        return respond("Não foi possível confirmar o código agora.", 503);
      }
      return respond(
        "Código incorreto ou já usado. Confira e tente de novo.",
        401,
        forward,
      );
    }

    const result = verified.safeParse(body);
    if (
      !result.success ||
      !(await authService.recordSuccessfulLogin(result.data.user.email))
    ) {
      return respond("Não foi possível confirmar o acesso.", 401);
    }
    return Response.json(
      { ok: true },
      { headers: forwardedChallengeHeaders(response) },
    );
  } catch {
    return respond("Não foi possível confirmar o código agora.", 503);
  }
}

async function callAuthenticatorProvider(
  request: Request,
  operation: "verify-totp" | "verify-backup-code" | "enable",
  input: Record<string, string | boolean>,
) {
  const { auth } = await import("@/infrastructure/auth/auth");
  const headers = new Headers(request.headers);
  headers.delete("content-length");
  return auth.handler(
    new Request(new URL(`/api/auth/two-factor/${operation}`, request.url), {
      method: "POST",
      headers,
      body: JSON.stringify(input),
    }),
  );
}

const setupInput = z.discriminatedUnion("step", [
  z
    .object({ step: z.literal("begin"), password: z.string().min(1).max(1000) })
    .strict(),
  z
    .object({
      step: z.literal("activate"),
      code: z
        .string()
        .trim()
        .regex(/^\d{6}$/),
    })
    .strict(),
]);
const setupPayload = z.object({
  totpURI: z.string(),
  backupCodes: z
    .array(z.string().regex(/^[A-Za-z0-9]{5}-[A-Za-z0-9]{5}$/))
    .min(1)
    .max(20),
});

export async function setUpAuthenticator(request: Request) {
  if (!isSameOriginAuthenticatorRequest(request)) {
    return respond("Solicitação não autorizada.", 403);
  }
  const input = setupInput.safeParse(await request.json().catch(() => null));
  if (!input.success) return respond("Confira os dados informados.", 400);

  try {
    const { auth } = await import("@/infrastructure/auth/auth");
    const session = await auth.api.getSession({ headers: request.headers });
    if (
      session?.user.role !== "ADMIN" ||
      session.user.accountStatus !== "ACTIVE" ||
      readAdminSupportViewToken(request.headers)
    ) {
      return respond(
        "Configuração disponível só para administradores na própria conta.",
        403,
      );
    }
    if (session.user.twoFactorEnabled) {
      return respond("O aplicativo autenticador já está ativo.", 409);
    }

    const response =
      input.data.step === "begin"
        ? await callAuthenticatorProvider(request, "enable", {
            password: input.data.password,
            method: "totp",
          })
        : await callAuthenticatorProvider(request, "verify-totp", {
            code: input.data.code,
            trustDevice: false,
          });

    if (!response.ok) {
      if (response.status === 429)
        return respond(
          "Muitas tentativas. Aguarde um pouco e tente de novo.",
          429,
          forwardedChallengeHeaders(response),
        );
      if (response.status >= 500)
        return respond(
          "Não foi possível configurar o autenticador agora.",
          503,
        );
      return respond(
        input.data.step === "begin"
          ? "Não foi possível iniciar. Confira a senha."
          : "Confira o código no seu aplicativo.",
        400,
      );
    }

    const body: unknown = await response.json().catch(() => null);
    if (input.data.step === "begin") {
      const setup = setupPayload.safeParse(body);
      if (!setup.success)
        return respond("Não foi possível iniciar a configuração.", 503);
      const uri = new URL(setup.data.totpURI);
      const key = uri.searchParams.get("secret");
      if (
        uri.protocol !== "otpauth:" ||
        uri.hostname !== "totp" ||
        !key ||
        !/^[A-Z2-7]+$/.test(key)
      ) {
        return respond("Não foi possível iniciar a configuração.", 503);
      }
      return Response.json(
        { key, recoveryCodes: setup.data.backupCodes },
        {
          headers: { "Cache-Control": "no-store" },
        },
      );
    }

    if (!verified.safeParse(body).success) {
      return respond("Não foi possível concluir a configuração.", 503);
    }
    // No session from before enrollment should keep admin access without the factor.
    // Do not forward the provider's rotated session; the user signs in again.
    await getDatabaseClient()
      .delete(authSessions)
      .where(eq(authSessions.userId, session.user.id));
    return Response.json(
      { ok: true },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return respond("Não foi possível configurar o autenticador agora.", 503);
  }
}
