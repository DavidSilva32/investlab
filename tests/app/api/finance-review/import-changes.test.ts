import { expect, it, vi } from "vitest";
const { read, receipt } = vi.hoisted(() => ({
  read: vi.fn(),
  receipt: vi.fn(),
}));
vi.mock("@/backend/repositories/monthly-import-review.repository", () => ({
  readMonthlyImportReview: read,
  readMonthlyImportReceipt: receipt,
}));
vi.mock("@/infrastructure/logging/api-request", () => ({
  withApiRequestLogging: (
    _method: string,
    _route: string,
    handler: (request: Request) => unknown,
  ) => handler,
}));
import { GET, POST } from "@/app/api/finance-review/import-changes/route";
const url = "https://investlab.test/api/finance-review/import-changes";
it("sanitizes month and receipt, returns no-store and marks only on POST", async () => {
  expect((await GET(new Request(url))).status).toBe(400);
  expect((await GET(new Request(url + "?month=2026-13"))).status).toBe(400);
  expect(
    (await GET(new Request(url + "?month=2026-11&receipt=x"))).status,
  ).toBe(404);
  expect(
    (await GET(new Request(url + "?month=2026-11&receipt=9007199254740999")))
      .status,
  ).toBe(404);
  receipt.mockResolvedValueOnce(null).mockResolvedValueOnce({ id: 5 });
  expect(
    (await GET(new Request(url + "?month=2026-11&receipt=5"))).status,
  ).toBe(404);
  const response = await GET(new Request(url + "?month=2026-11&receipt=5"));
  expect(await response.json()).toEqual({ id: 5 });
  expect(response.headers.get("Cache-Control")).toBe("no-store");
  expect(receipt).toHaveBeenLastCalledWith("2026-11", 5);
  read.mockResolvedValue({ reviewedAt: null, changes: [] });
  expect((await GET(new Request(url + "?month=2026-11"))).status).toBe(200);
  expect(read).toHaveBeenLastCalledWith("2026-11", null);
  expect(
    (
      await POST(
        new Request(url + "?month=2026-11&receipt=5", { method: "POST" }),
      )
    ).status,
  ).toBe(400);
  const mark = () =>
    POST(
      new Request(url + "?month=2026-11&snapshot=" + "a".repeat(64), {
        method: "POST",
      }),
    );
  expect((await mark()).status).toBe(200);
  expect(read).toHaveBeenLastCalledWith("2026-11", "a".repeat(64));
  read.mockResolvedValueOnce(null);
  expect((await mark()).status).toBe(409);
});
