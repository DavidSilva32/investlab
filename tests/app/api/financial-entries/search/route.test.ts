import { expect, it, vi } from "vitest";
const find = vi.hoisted(() => vi.fn());
vi.mock("@/backend/services/financial-entry-search.service", async (load) => ({
  ...(await load<
    typeof import("@/backend/services/financial-entry-search.service")
  >()),
  searchFinancialEntries: find,
}));
vi.mock("@/infrastructure/logging/api-request", () => ({
  withApiRequestLogging: (
    _method: unknown,
    _route: unknown,
    handler: unknown,
  ) => handler,
}));
vi.mock("@/infrastructure/logging/logger", () => ({
  logger: { warn: vi.fn() },
}));
import { POST } from "@/app/api/financial-entries/search/route";
import { logger } from "@/infrastructure/logging/logger";

it("does not cache responses, validates the body and never logs the private search or underlying error", async () => {
  const req = (body: string) =>
    new Request("http://localhost/api/financial-entries/search", {
      method: "POST",
      body,
    });
  for (const body of ["{", JSON.stringify({ term: "?", page: 1 })]) {
    const bad = await POST(req(body));
    expect(bad.status).toBe(400);
    expect(bad.headers.get("cache-control")).toBe("no-store");
    expect(find).not.toHaveBeenCalled();
  }
  const term = "Compra privada";
  const body = JSON.stringify({ term, page: 1 });
  find.mockResolvedValueOnce({ matches: [], hasMore: false });
  const ok = await POST(req(body));
  expect(ok.headers.get("cache-control")).toBe("no-store");
  expect(await ok.json()).toEqual({ matches: [], hasMore: false });
  expect(find).toHaveBeenCalledWith({ term, page: 1 });
  find.mockRejectedValueOnce(new Error(term));
  const failure = await POST(req(body));
  expect(failure.status).toBe(500);
  expect(await failure.json()).toEqual({
    message: "Não foi possível buscar os lançamentos.",
  });
  expect(logger.warn).toHaveBeenCalledWith("financial_entry_search_failed");
});
