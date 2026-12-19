import { classifyActionableBetaDeadline } from "@/lib/admin-access-attention";
import { getAdminWeeklySignups } from "@/lib/admin-weekly-signups";
import { createHash, createHmac, randomBytes } from "node:crypto";
import { authRepository } from "@/backend/repositories/auth.repository";
import { ApplicationError } from "@/backend/errors/application-error";
import { getCurrentTermsVersion } from "@/lib/privacy-policy";
import { normalizeBrazilianPhone } from "@/lib/brazilian-phone";

const tokenLifetimeMs = 1000 * 60 * 60 * 24;
const privateInvitationPrefix = "private-v1-";
// Bind the access policy to the token's entire stored digest. Legacy links
// keep the original beta and cannot gain access by editing the prefix.
const digest = (token: string) =>
  createHash("sha256").update(token).digest("hex");
const createToken = () => randomBytes(32).toString("base64url");

export class AuthService {
  private publicSignupConflict() {
    return new ApplicationError(
      "Não foi possível criar a conta com esses dados. Confira o e-mail e tente novamente.",
      409,
    );
  }

  async updateOwnProfile(id: string, name: string, phone?: string | null) {
    const normalizedPhone =
      phone === undefined ? undefined : normalizeBrazilianPhone(phone);
    if (phone !== undefined && normalizedPhone === undefined) {
      throw new ApplicationError(
        "Informe um telefone com DDD e 8 ou 9 dígitos.",
        400,
      );
    }
    let user: Awaited<ReturnType<typeof authRepository.updateOwnProfile>>;
    try {
      user = await authRepository.updateOwnProfile({
        id,
        name: name.trim(),
        ...(phone !== undefined ? { phone: normalizedPhone } : {}),
      });
    } catch {
      throw new ApplicationError("Não foi possível atualizar seu perfil.", 500);
    }
    if (!user) {
      throw new ApplicationError("Não foi possível atualizar seu perfil.", 404);
    }
    return Response.json(
      { ok: true, name: user.name, phone: user.phone },
      { headers: { "Cache-Control": "no-store" } },
    );
  }

  async changeOwnPassword(
    currentPassword: string,
    newPassword: string,
    headers: Headers,
  ) {
    const { auth } = await import("@/infrastructure/auth/auth");
    let response: Response;
    try {
      response = await auth.api.changePassword({
        body: { currentPassword, newPassword, revokeOtherSessions: true },
        headers,
        asResponse: true,
      });
    } catch {
      throw new ApplicationError("Não foi possível alterar sua senha.", 500);
    }
    if (!response.ok) {
      if (response.status === 400) {
        throw new ApplicationError(
          "Não foi possível validar a senha atual. Confira a senha e tente novamente.",
          400,
        );
      }
      if (response.status === 401) {
        throw new ApplicationError(
          "Sua sessão não pôde ser validada. Entre novamente.",
          401,
        );
      }
      if (response.status === 403) {
        throw new ApplicationError("A alteração não foi autorizada.", 403);
      }
      throw new ApplicationError("Não foi possível alterar sua senha.", 500);
    }
    // Better Auth returns the rotated session token in its JSON body when
    // other sessions are revoked. Keep only its HttpOnly cookie for the
    // current session; never expose that token to client-side code.
    return this.safeAuthSuccess(response);
  }

  private async safeAuthSuccess(response: Response) {
    const headers = new Headers({ "Cache-Control": "no-store" });
    for (const cookie of response.headers.getSetCookie()) {
      headers.append("Set-Cookie", cookie);
    }
    return Response.json({ ok: true }, { status: response.status, headers });
  }

  async checkLoginRateLimit(request: Request, normalizedEmail: string) {
    const secret = process.env.AUTH_SECRET;
    if (!secret || secret.length < 32)
      throw new Error("Authentication rate limiter is not configured.");
    const key = (kind: string, value: string) =>
      createHmac("sha256", secret).update(`${kind}:${value}`).digest("hex");
    // x-real-ip is trusted only when the ingress overwrites it. Never trust
    // x-forwarded-for, which clients can supply directly. Identity throttling
    // still applies when the trusted ingress header is absent.
    const trustedIngressIp = request.headers.get("x-real-ip")?.trim();
    return authRepository.checkAuthenticationRateLimits({
      keys: [
        ...(trustedIngressIp
          ? [{ key: key("ip", trustedIngressIp), maximum: 10 }]
          : []),
        {
          key: key("email", normalizedEmail.trim().toLowerCase()),
          maximum: 10,
        },
      ],
      now: Date.now(),
      windowMs: 60 * 1000,
    });
  }

  async checkPublicSignupRateLimit(request: Request, normalizedEmail: string) {
    const secret = process.env.AUTH_SECRET;
    if (!secret || secret.length < 32)
      throw new Error("Authentication rate limiter is not configured.");
    const key = (kind: string, value: string) =>
      createHmac("sha256", secret).update(`${kind}:${value}`).digest("hex");
    // The platform ingress normally supplies x-real-ip. If it is absent,
    // throttle all such requests through one conservative shared bucket;
    // falling back to email alone would let one client create many accounts.
    // This also keeps local development deliberate: requests without an IP
    // header share the same five-attempt window.
    const trustedIngressIp = request.headers.get("x-real-ip")?.trim();
    return authRepository.checkAuthenticationRateLimits({
      keys: [
        {
          key: key("signup-ip", trustedIngressIp || "shared-no-trusted-ip"),
          maximum: 5,
        },
        {
          key: key("signup-email", normalizedEmail.trim().toLowerCase()),
          maximum: 5,
        },
      ],
      now: Date.now(),
      windowMs: 60 * 1000,
    });
  }

  async createPublicBetaAccount(input: {
    request: Request;
    email: string;
    name: string;
    password: string;
    acceptTerms: boolean;
    termsVersion: string;
  }) {
    const termsVersion = getCurrentTermsVersion();
    if (input.acceptTerms !== true) {
      throw new ApplicationError(
        "É necessário aceitar os Termos de Uso para criar a conta.",
        400,
      );
    }
    if (input.termsVersion !== termsVersion) {
      throw new ApplicationError(
        "A versão dos Termos mudou. Atualize a página e leia a versão vigente.",
        409,
      );
    }
    if (input.password.length < 12) {
      throw new ApplicationError(
        "A senha deve ter pelo menos 12 caracteres.",
        400,
      );
    }

    const email = input.email.trim().toLowerCase();
    let retryAfter: number | null;
    try {
      retryAfter = await this.checkPublicSignupRateLimit(input.request, email);
    } catch {
      throw new ApplicationError(
        "O cadastro está temporariamente indisponível.",
        503,
      );
    }
    if (retryAfter !== null) {
      throw new ApplicationError(
        "Muitas tentativas de cadastro. Aguarde antes de tentar novamente.",
        429,
        retryAfter,
      );
    }
    if (await authRepository.findUserByEmail(email)) {
      throw this.publicSignupConflict();
    }

    try {
      const { auth } = await import("@/infrastructure/auth/auth");
      const context = await auth.$context;
      const passwordHash = await context.password.hash(input.password);
      await authRepository.createPublicBetaAccount({
        email,
        name: input.name.trim(),
        passwordHash,
        termsVersion,
      });
    } catch (error) {
      const databaseError = error as {
        code?: unknown;
        cause?: { code?: unknown };
      };
      if (
        databaseError.code === "23505" ||
        databaseError.cause?.code === "23505"
      ) {
        throw this.publicSignupConflict();
      }
      throw new ApplicationError(
        "Não foi possível criar a conta. Confira os dados e tente novamente.",
        500,
      );
    }
  }

  async listAdministrationData() {
    const [users, invitations, passwordResets] = await Promise.all([
      authRepository.listUsers(),
      authRepository.listInvitations(),
      authRepository.listPasswordResets(),
    ]);
    const now = Date.now();
    const statusOf = (item: {
      usedAt: Date | null;
      revokedAt: Date | null;
      expiresAt: Date;
    }) =>
      item.usedAt
        ? "used"
        : item.revokedAt
          ? "revoked"
          : item.expiresAt.getTime() <= now
            ? "expired"
            : "pending";
    return {
      users,
      statsAsOf: now,
      stats: {
        totalUsers: users.length,
        weeklySignups: getAdminWeeklySignups(
          users.map((user) => user.createdAt),
          now,
        ),
        activeUsers: users.filter((user) => user.accountStatus === "ACTIVE")
          .length,
        pendingUsers: users.filter((user) => user.accountStatus === "PENDING")
          .length,
        disabledUsers: users.filter((user) => user.accountStatus === "DISABLED")
          .length,
        expiringTrials: users.filter(
          (user) =>
            classifyActionableBetaDeadline(user, now) === "beta-a-vencer",
        ).length,
        expiredTrials: users.filter(
          (user) =>
            classifyActionableBetaDeadline(user, now) === "beta-vencido",
        ).length,
        invitationsPending: invitations.filter(
          (invitation) =>
            !invitation.usedAt &&
            !invitation.revokedAt &&
            invitation.expiresAt.getTime() > now,
        ).length,
      },
      invitations: invitations.map((invitation) => ({
        ...invitation,
        status: statusOf(invitation),
      })),
      passwordResets: passwordResets.map((reset) => ({
        ...reset,
        status: statusOf(reset),
      })),
    };
  }

  async canAttemptLogin(email: string) {
    const user = await authRepository.getLoginEligibility(email);
    return !user || user.accountStatus !== "DISABLED";
  }

  async recordSuccessfulLogin(email: string) {
    return authRepository.recordSuccessfulLogin(email);
  }

  async updateManagedUser(input: {
    id: string;
    actorId: string;
    name?: string;
    role?: "USER" | "ADMIN";
    isActive?: boolean;
    betaExpiresAt?: Date | null;
  }) {
    const updates = { ...input };
    if (updates.name !== undefined) {
      updates.name = updates.name.trim();
      if (!updates.name) {
        throw new ApplicationError("Informe o nome do usuário.", 400);
      }
    }
    if (
      updates.name === undefined &&
      updates.role === undefined &&
      updates.isActive === undefined &&
      updates.betaExpiresAt === undefined
    ) {
      throw new ApplicationError(
        "Informe ao menos um campo para atualizar.",
        400,
      );
    }

    if (
      updates.betaExpiresAt instanceof Date &&
      updates.betaExpiresAt.getTime() <= Date.now()
    ) {
      throw new ApplicationError(
        "A nova data de acesso precisa estar no futuro.",
        400,
      );
    }

    const result = await authRepository.updateManagedUser(updates);
    if (result.kind === "not-found") {
      throw new ApplicationError("Usuário não encontrado.", 404);
    }
    if (result.kind === "self-deactivation") {
      throw new ApplicationError(
        "Você não pode desativar a própria conta.",
        409,
      );
    }
    if (result.kind === "last-admin") {
      throw new ApplicationError(
        "Não é possível desativar ou remover o papel do último administrador ativo.",
        409,
      );
    }
    if (result.kind === "no-beta-deadline") {
      throw new ApplicationError("Esta conta já está sem prazo.", 409);
    }
    if (result.kind === "trial-not-extended") {
      throw new ApplicationError(
        "A nova data deve ser posterior ao prazo atual do acesso.",
        409,
      );
    }
  }

  async deleteManagedUser(id: string, actorId: string, confirmEmail: string) {
    const target = await authRepository.findUserById(id);
    if (!target) throw new ApplicationError("Usuário não encontrado.", 404);
    if (
      target.email.trim().toLowerCase() !== confirmEmail.trim().toLowerCase()
    ) {
      throw new ApplicationError(
        "O e-mail de confirmação não corresponde à conta selecionada.",
        400,
      );
    }
    const result = await authRepository.deleteManagedUser({ id, actorId });
    if (result.kind === "not-found") {
      throw new ApplicationError("Usuário não encontrado.", 404);
    }
    if (result.kind === "self-delete") {
      throw new ApplicationError(
        "Você não pode excluir a própria conta por esta tela.",
        409,
      );
    }
    if (result.kind === "last-admin") {
      throw new ApplicationError(
        "Não é possível excluir o último administrador ativo.",
        409,
      );
    }
  }

  async createInvitation(emailValue: string, createdByUserId: string) {
    const email = emailValue.trim().toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(email)) {
      throw new ApplicationError("Informe um e-mail válido.", 400);
    }
    if (await authRepository.findUserByEmail(email)) {
      throw new ApplicationError("Não foi possível emitir o convite.", 409);
    }
    const token = privateInvitationPrefix + createToken();
    await authRepository.createInvitation({
      email,
      tokenHash: digest(token),
      expiresAt: new Date(Date.now() + 7 * tokenLifetimeMs),
      createdByUserId,
    });
    return { url: `/convite/${token}` };
  }

  async revokeInvitation(id: string) {
    if (!(await authRepository.revokeInvitation(id))) {
      throw new ApplicationError("O convite não está mais pendente.", 409);
    }
  }

  async revokePasswordReset(id: string) {
    if (!(await authRepository.revokePasswordReset(id))) {
      throw new ApplicationError(
        "O link de redefinição não está mais pendente.",
        409,
      );
    }
  }

  async activateInvitation(
    token: string,
    name: string,
    password: string,
    acceptTerms: boolean,
    acceptedTermsVersion: string,
  ) {
    const termsVersion = getCurrentTermsVersion();
    if (acceptTerms !== true) {
      throw new ApplicationError(
        "É necessário aceitar os Termos de Uso para ativar a conta.",
        400,
      );
    }
    if (acceptedTermsVersion !== termsVersion) {
      throw new ApplicationError(
        "A versão dos Termos mudou. Atualize a página e leia a versão vigente.",
        409,
      );
    }
    if (password.length < 12) {
      throw new ApplicationError(
        "A senha deve ter pelo menos 12 caracteres.",
        400,
      );
    }
    const tokenHash = digest(token);
    if (!(await authRepository.claimInvitationExistsUnused(tokenHash))) {
      throw new ApplicationError(
        "Este convite é inválido, expirou ou já foi utilizado.",
        400,
      );
    }
    const { auth } = await import("@/infrastructure/auth/auth");
    const context = await auth.$context;
    const passwordHash = await context.password.hash(password);
    try {
      if (
        !(await authRepository.activateInvitation({
          tokenHash,
          ...(token.startsWith(privateInvitationPrefix) && { noExpiry: true }),
          name: name.trim(),
          passwordHash,
          termsVersion,
        }))
      ) {
        throw new ApplicationError(
          "Este convite é inválido, expirou ou já foi utilizado.",
          400,
        );
      }
    } catch (error) {
      if (error instanceof ApplicationError) throw error;
      throw new ApplicationError(
        "Não foi possível ativar o convite. Solicite um novo link ao administrador.",
        400,
      );
    }
  }

  async createPasswordReset(emailValue: string, createdByUserId: string) {
    const email = emailValue.trim().toLowerCase();
    const user = await authRepository.findUserByEmail(email);
    if (!user)
      throw new ApplicationError(
        "Não foi possível emitir o link de redefinição.",
        404,
      );
    const token = createToken();
    await authRepository.createPasswordReset({
      userId: user.id,
      tokenHash: digest(token),
      expiresAt: new Date(Date.now() + tokenLifetimeMs),
      createdByUserId,
    });
    return { url: `/redefinir-senha/${token}` };
  }

  async resetPassword(token: string, newPassword: string) {
    if (newPassword.length < 12) {
      throw new ApplicationError(
        "A senha deve ter pelo menos 12 caracteres.",
        400,
      );
    }
    const { auth } = await import("@/infrastructure/auth/auth");
    const context = await auth.$context;
    const passwordHash = await context.password.hash(newPassword);
    if (
      !(await authRepository.applyPasswordReset(digest(token), passwordHash))
    ) {
      throw new ApplicationError(
        "Este link é inválido, expirou ou já foi utilizado.",
        400,
      );
    }
  }
}

export const authService = new AuthService();
