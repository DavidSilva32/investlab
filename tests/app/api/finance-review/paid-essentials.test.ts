import { beforeEach, expect, it, vi } from "vitest";
import { GET, POST } from "@/app/api/finance-review/paid-essentials/route";
import { runWithDataOwner } from "@/infrastructure/auth/data-owner-context";

const mocks = vi.hoisted(() => ({
  available: vi.fn(),
  get: vi.fn(),
  confirm: vi.fn(),
}));
vi.mock("@/backend/repositories/financial-paid-essential.repository", () => ({
  getPaidEssentialReview: mocks.get,
  confirmPaidEssentialReview: mocks.confirm,
}));
vi.mock("@/backend/repositories/reserve-achievement.repository", () => ({
  achievementsAvailable: mocks.available,
}));
vi.mock("@/infrastructure/logging/api-request", () => ({
  withApiRequestLogging: (
    _method: string,
    _path: string,
    handler: (request: Request) => Promise<Response>,
  ) => handler,
}));
vi.mock("@/lib/valuation-date", () => ({
  todayInSaoPaulo: () => "2026-12-06",
}));

const asOwner = <T>(operation: () => T) =>
  runWithDataOwner("owner-fixture", operation);
const endpoint = "http://localhost/api/finance-review/paid-essentials";
const month = "2026-11";
const revision = "a".repeat(64);
const choices = [
  {
    entryId: "0980a641-9f40-4257-9830-e7c4396cb8a9",
    classification: "essential",
  },
];
const proof = { month, revision, choices };
const blocked = { month, status: "blocked", reason: "Confirme o extrato." };

function request(
  method: "GET" | "POST",
  { path = "", owner = "owner-fixture", body = JSON.stringify(proof) } = {},
) {
  return new Request(endpoint + path, {
    method,
    headers: {
      "x-finance-expected-owner": owner,
      "content-type": "application/json",
    },
    ...(method === "POST" ? { body } : {}),
  });
}
beforeEach(() => {
  vi.resetAllMocks();
  mocks.available.mockReturnValue(true);
});

it.each([
  ["GET", GET],
  ["POST", POST],
] as const)(
  "enforces feature switch and server-side owner binding on %s",
  async (method, handler) => {
    mocks.available.mockReturnValueOnce(false);
    expect((await asOwner(() => handler(request(method)))).status).toBe(404);
    expect((await handler(request(method))).status).toBe(403);
    expect(
      (await asOwner(() => handler(request(method, { owner: "other" }))))
        .status,
    ).toBe(403);
    expect(mocks.get).not.toHaveBeenCalled();
    expect(mocks.confirm).not.toHaveBeenCalled();
  },
);

it("only reads a valid closed month and always keeps the owner data out of caches", async () => {
  for (const path of ["", "?month=banana", "?month=2026-12"]) {
    expect((await asOwner(() => GET(request("GET", { path })))).status).toBe(
      400,
    );
  }
  expect(mocks.get).not.toHaveBeenCalled();
  mocks.get
    .mockResolvedValueOnce(blocked)
    .mockRejectedValueOnce(new Error("internal fixture"));
  const good = await asOwner(() =>
    GET(request("GET", { path: "?month=2026-11" })),
  );
  expect(await good.json()).toEqual(blocked);
  expect(good.headers.get("cache-control")).toBe("no-store");
  expect(mocks.get).toHaveBeenLastCalledWith(month);
  const failed = await asOwner(() =>
    GET(request("GET", { path: "?month=2026-11" })),
  );
  expect(failed.status).toBe(503);
  expect(await failed.text()).not.toContain("internal fixture");
});

it("rejects malformed JSON, invalid dates, invalid rows and extra private data on POST", async () => {
  for (const body of [
    "{",
    JSON.stringify({ ...proof, month: "2026-12" }),
    JSON.stringify({
      ...proof,
      choices: [{ ...choices[0], classification: "unknown" }],
    }),
    JSON.stringify({
      ...proof,
      choices: [{ ...choices[0], netPaidCents: "1200" }],
    }),
  ]) {
    expect((await asOwner(() => POST(request("POST", { body })))).status).toBe(
      400,
    );
  }
  expect(mocks.confirm).not.toHaveBeenCalled();
});

it("distinguishes accepted/blocked proof, stale revisions and infrastructure failure", async () => {
  mocks.confirm
    .mockResolvedValueOnce({
      month,
      status: "reviewable",
      confirmed: true,
      choices,
      revision,
    })
    .mockResolvedValueOnce(blocked)
    .mockResolvedValueOnce(null)
    .mockRejectedValueOnce(new Error("internal fixture"));
  const accepted = await asOwner(() => POST(request("POST")));
  expect((await accepted.json()).confirmed).toBe(true);
  expect(accepted.headers.get("cache-control")).toBe("no-store");
  expect(mocks.confirm).toHaveBeenLastCalledWith(month, revision, choices);
  expect(await (await asOwner(() => POST(request("POST")))).json()).toEqual(
    blocked,
  );
  const stale = await asOwner(() => POST(request("POST")));
  expect(stale.status).toBe(409);
  expect(stale.headers.get("cache-control")).toBe("no-store");
  const failed = await asOwner(() => POST(request("POST")));
  expect(failed.status).toBe(503);
  expect(await failed.text()).not.toContain("internal fixture");
});
