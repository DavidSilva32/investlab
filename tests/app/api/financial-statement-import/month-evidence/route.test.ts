import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ load: vi.fn(), log: vi.fn() }));
vi.mock("@/backend/repositories/finance-import-evidence.repository", () => ({
  loadFinanceImportEvidence: mocks.load,
}));
vi.mock("@/infrastructure/logging/api-request", () => ({
  withApiRequestLogging: (method: string, route: string, handler: unknown) => {
    expect(method).toBe("GET");
    expect(route).toBe("/api/financial-statement-import/month-evidence");
    return handler;
  },
}));
vi.mock("@/infrastructure/logging/logger", () => ({
  logger: { error: mocks.log },
}));

import { GET } from "@/app/api/financial-statement-import/month-evidence/route";

describe("monthly import evidence route", () => {
  beforeEach(() => vi.clearAllMocks());
  it.each(["", "?month=2026-00"])(
    "rejects invalid month %s without reading persisted data",
    async (search) => {
      const r = await GET(
        new Request(
          "http://localhost/api/financial-statement-import/month-evidence" +
            search,
        ),
      );
      expect(r.status).toBe(400);
      expect(mocks.load).not.toHaveBeenCalled();
    },
  );
  it("returns only sourced evidence with no cache", async () => {
    mocks.load.mockResolvedValue({ bank: null, b3: null });
    const r = await GET(
      new Request(
        "http://localhost/api/financial-statement-import/month-evidence?month=2026-11",
      ),
    );
    expect(r.status).toBe(200);
    expect(r.headers.get("cache-control")).toBe("no-store");
    expect(await r.json()).toEqual({ bank: null, b3: null });
    expect(mocks.load).toHaveBeenCalledWith("2026-11", "2026-12");
  });
  it("returns a safe error, not fabricated absence", async () => {
    mocks.load.mockRejectedValue(new Error("source failed"));
    const r = await GET(
      new Request(
        "http://localhost/api/financial-statement-import/month-evidence?month=2026-11",
      ),
    );
    expect(r.status).toBe(500);
    expect(await r.json()).toEqual({
      message: "Não foi possível confirmar as importações deste mês.",
    });
    expect(mocks.log).toHaveBeenCalledOnce();
  });
});
