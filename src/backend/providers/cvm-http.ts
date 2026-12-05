import { ApplicationError } from "@/backend/errors/application-error";
import { retryAfterSeconds } from "@/lib/http/retry-after";

export function checkCvmResponse(response: Response, archive: string) {
  if (response.ok) return;
  const message = `CVM ${archive} request failed: ${response.status}`;
  if (response.status === 429) {
    throw new ApplicationError(
      message,
      429,
      retryAfterSeconds(response.headers.get("retry-after")) ?? undefined,
    );
  }
  throw new Error(message);
}
