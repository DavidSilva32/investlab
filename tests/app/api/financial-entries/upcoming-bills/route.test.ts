import { expect, it, vi } from "vitest";
const getBills = vi.hoisted(() => vi.fn());
vi.mock("@/backend/services/financial-bills.service", () => ({
  getFinancialBills: getBills,
}));
vi.mock("@/infrastructure/logging/api-request", () => ({
  getApiRequestId: () => "request-id",
  withApiRequestLogging: (
    _method: unknown,
    _route: unknown,
    handler: unknown,
  ) => handler,
}));
vi.mock("@/infrastructure/logging/logger", () => ({
  logger: { warn: vi.fn() },
}));
import { GET } from "@/app/api/financial-entries/upcoming-bills/route";
import { logger } from "@/infrastructure/logging/logger";

it("does not cache private data and returns a generic failure for read errors", async () => {
  const incoming = () =>
    new Request("http://localhost/api/financial-entries/upcoming-bills");
  getBills.mockResolvedValueOnce({ overdue: [], upcoming: [] });
  const result = await GET(incoming());
  expect(result.headers.get("cache-control")).toBe("no-store");
  expect(await result.json()).toEqual({ overdue: [], upcoming: [] });

  getBills.mockRejectedValueOnce(new Error("private detail"));
  const failed = await GET(incoming());
  expect(failed.status).toBe(500);
  expect(await failed.json()).toEqual({
    message: "Não foi possível carregar as contas.",
  });
  expect(logger.warn).toHaveBeenCalledWith(
    "financial_bills_failed",
    expect.objectContaining({ requestId: "request-id" }),
  );
});
