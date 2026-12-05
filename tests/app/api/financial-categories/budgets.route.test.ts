import { beforeEach, describe, expect, it, vi } from "vitest";
import { getDataOwnerId } from "@/infrastructure/auth/data-owner-context";

const mocks = vi.hoisted(() => ({
  getUser: vi.fn(),
  list: vi.fn(),
  listCategories: vi.fn(),
  save: vi.fn(),
  remove: vi.fn(),
}));
vi.mock("@/infrastructure/auth/authorization", () => ({
  getAuthenticatedUser: mocks.getUser,
}));
vi.mock("@/backend/services/privacy-center.service", () => ({
  privacyCenterService: { hasAcceptedCurrentTerms: vi.fn(async () => true) },
}));
vi.mock("@/backend/repositories/financial-category-budget.repository", () => ({
  financialCategoryBudgetRepository: {
    list: mocks.list,
    save: mocks.save,
    remove: mocks.remove,
  },
}));
vi.mock("@/backend/repositories/financial.repository", () => ({
  financialRepository: { listCategories: mocks.listCategories },
}));

import { DELETE, GET, PUT } from "@/app/api/financial-categories/budgets/route";

const baseUrl = "https://investlab.test/api/financial-categories/budgets";
const categoryId = "24e0fa40-0563-4e4e-a52e-64fab0e6f79f";
const input = { month: "2026-12", categoryId, amount: "300.00" };

function write(
  method: "PUT" | "DELETE",
  body: unknown,
  origin = "https://investlab.test",
) {
  return new Request(baseUrl, {
    method,
    headers: { origin },
    body: JSON.stringify(body),
  });
}

describe("monthly category budgets", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.getUser.mockResolvedValue({ id: "signed-in-owner", role: "USER" });
    mocks.listCategories.mockResolvedValue([
      { id: categoryId, kind: "EXPENSE", active: true },
    ]);
    mocks.list.mockImplementation(async () => [
      { categoryId, amount: "300.00", owner: getDataOwnerId() },
    ]);
  });

  it("returns only the selected month in an owner context and disables caching", async () => {
    const response = await GET(
      new Request(`${baseUrl}?month=2026-12&userId=another-user`),
    );
    expect(mocks.list).toHaveBeenCalledExactlyOnceWith("2026-12-01");
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(await response.json()).toEqual({
      budgets: [{ categoryId, amount: "300.00", owner: "signed-in-owner" }],
    });
  });

  it("writes and removes only the signed-in owner's selected category and month", async () => {
    mocks.save.mockImplementation(async () =>
      expect(getDataOwnerId()).toBe("signed-in-owner"),
    );
    mocks.remove.mockImplementation(async () =>
      expect(getDataOwnerId()).toBe("signed-in-owner"),
    );
    const body = { ...input, userId: "another-user" };
    expect((await PUT(write("PUT", body))).status).toBe(200);
    expect(mocks.save).toHaveBeenCalledExactlyOnceWith("2026-12-01", {
      categoryId,
      amount: "300.00",
    });
    expect((await DELETE(write("DELETE", body))).status).toBe(200);
    expect(mocks.remove).toHaveBeenCalledExactlyOnceWith(
      "2026-12-01",
      categoryId,
    );
  });

  it("rejects unauthenticated queries and mutations without looking up data", async () => {
    mocks.getUser.mockResolvedValue(null);
    expect((await GET(new Request(`${baseUrl}?month=2026-12`))).status).toBe(
      401,
    );
    expect((await PUT(write("PUT", input))).status).toBe(401);
    expect((await DELETE(write("DELETE", input))).status).toBe(401);
    expect(mocks.list).not.toHaveBeenCalled();
    expect(mocks.listCategories).not.toHaveBeenCalled();
    expect(mocks.remove).not.toHaveBeenCalled();
  });

  it("rejects cross-origin mutations", async () => {
    expect(
      (await PUT(write("PUT", input, "https://another.test"))).status,
    ).toBe(403);
    expect(
      (await DELETE(write("DELETE", input, "https://another.test"))).status,
    ).toBe(403);
    expect(mocks.listCategories).not.toHaveBeenCalled();
    expect(mocks.remove).not.toHaveBeenCalled();
  });

  it("rejects invalid months, categories and amounts", async () => {
    expect((await GET(new Request(`${baseUrl}?month=2026-13`))).status).toBe(
      400,
    );
    expect((await PUT(write("PUT", { ...input, amount: "0.00" }))).status).toBe(
      400,
    );
    expect(
      (await PUT(write("PUT", { ...input, amount: "1000000000000.00" })))
        .status,
    ).toBe(400);
    expect(
      (await DELETE(write("DELETE", { ...input, categoryId: "bad" }))).status,
    ).toBe(400);
    expect(mocks.list).not.toHaveBeenCalled();
    expect(mocks.save).not.toHaveBeenCalled();
  });

  it.each([PUT, DELETE])(
    "rejects an unreadable request body",
    async (handler) => {
      const request = new Request(baseUrl, {
        method: handler === PUT ? "PUT" : "DELETE",
        headers: { origin: "https://investlab.test" },
        body: "{",
      });
      expect((await handler(request)).status).toBe(400);
      expect(mocks.save).not.toHaveBeenCalled();
      expect(mocks.remove).not.toHaveBeenCalled();
    },
  );

  it.each([
    [],
    [{ id: categoryId, kind: "INCOME", active: true }],
    [{ id: categoryId, kind: "EXPENSE", active: false }],
  ])(
    "accepts only active expense categories accessible to the owner",
    async (...items) => {
      mocks.listCategories.mockResolvedValue(items);
      expect((await PUT(write("PUT", input))).status).toBe(422);
      expect(mocks.save).not.toHaveBeenCalled();
    },
  );
});
