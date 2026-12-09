import { beforeEach, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  user: vi.fn(),
  terms: vi.fn(),
  read: vi.fn(),
  save: vi.fn(),
}));
vi.mock("@/infrastructure/auth/authorization", () => ({
  getAuthenticatedUser: m.user,
}));
vi.mock("@/backend/services/privacy-center.service", () => ({
  privacyCenterService: { hasAcceptedCurrentTerms: m.terms },
}));
vi.mock("@/backend/services/billing.service", () => ({ billingService: {} }));
vi.mock("@/backend/repositories/monthly-contribution.repository", () => ({
  monthlyContributionRepository: m,
}));

import { GET, PUT } from "@/app/api/finance-review/contribution/route";
import { getDataOwnerId } from "@/infrastructure/auth/data-owner-context";
import { contributionMonthNow } from "@/lib/monthly-contribution";

const path = "https://investlab.test/api/finance-review/contribution";
const owner = "fixture-account";
const read = (month: string, expected = owner) =>
  GET(
    new Request(path + "?month=" + month, {
      headers: { "x-finance-expected-owner": expected },
    }),
  );
const save = (
  value: unknown,
  expected = owner,
  contentType = "application/json",
  raw = false,
) =>
  PUT(
    new Request(path, {
      method: "PUT",
      headers: {
        "content-type": contentType,
        "x-finance-expected-owner": expected,
      },
      body: raw ? String(value) : JSON.stringify(value),
    }),
  );

beforeEach(() => {
  vi.resetAllMocks();
  m.user.mockResolvedValue({
    id: owner,
    role: "USER",
    accountStatus: "ACTIVE",
  });
  m.terms.mockResolvedValue(true);
});

it("requires an authenticated matching owner on reads and writes", async () => {
  m.user.mockResolvedValueOnce(null);
  expect((await read("2026-01")).status).toBe(401);
  expect((await read("2026-01", "another")).status).toBe(403);
  expect(
    (await save({ month: "2026-01", amountCents: "0" }, "another")).status,
  ).toBe(403);
  expect(m.read).not.toHaveBeenCalled();
  expect(m.save).not.toHaveBeenCalled();
});

it("returns a true empty record and keeps read scoping and failures explicit", async () => {
  m.read.mockImplementationOnce(() => {
    expect(getDataOwnerId()).toBe(owner);
    return null;
  });
  const empty = await read("2026-01");
  expect(empty.headers.get("Cache-Control")).toBe("no-store");
  expect(await empty.json()).toEqual({ contribution: null });
  expect((await read("2026-13")).status).toBe(400);
  m.read.mockRejectedValueOnce(new Error("internal"));
  const fail = await read("2026-01");
  expect(fail.status).toBe(503);
  expect(await fail.json()).not.toHaveProperty("error");
});

it("sends exact cumulative totals and preserves explicit zero", async () => {
  const month = contributionMonthNow();
  const record = (amountCents: string) => ({
    month,
    amountCents,
    source: "client_reported",
    confirmedAt: "2026-01-01T00:00:00Z",
  });
  m.save.mockImplementation((mth, cents) => {
    expect(mth).toBe(month);
    expect(getDataOwnerId()).toBe(owner);
    return record(cents);
  });
  for (const amountCents of ["800000", "1000000", "0"]) {
    const response = await save({ month, amountCents });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      contribution: record(amountCents),
    });
  }
  expect(m.save.mock.calls).toEqual([
    [month, "800000"],
    [month, "1000000"],
    [month, "0"],
  ]);
  m.save.mockRejectedValueOnce(new Error("database unavailable"));
  expect((await save({ month, amountCents: "1" })).status).toBe(503);
});

it("rejects invalid month, future month, extraneous user scope and invalid cent strings", async () => {
  const month = contributionMonthNow();
  const invalid = [
    { month, amountCents: "1.1" },
    { month, amountCents: "-1" },
    { month, amountCents: "01" },
    { month, amountCents: "1000000000000" },
    { month, amountCents: "" },
    { month: "2099-12", amountCents: "1" },
    { month, amountCents: "1", userId: "someone-else" },
  ];
  for (const value of invalid) expect((await save(value)).status).toBe(400);
  expect((await save("not json", owner, "application/json", true)).status).toBe(
    400,
  );
  expect((await save({}, owner, "text/plain")).status).toBe(415);
  expect(m.save).not.toHaveBeenCalled();
});
