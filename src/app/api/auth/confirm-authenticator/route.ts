import { confirmAuthenticator } from "@/backend/controllers/authenticator.controller";
import { withApiRequestLogging } from "@/infrastructure/logging/api-request";

export const runtime = "nodejs";

export const POST = withApiRequestLogging(
  "POST",
  "/api/auth/confirm-authenticator",
  confirmAuthenticator,
);
