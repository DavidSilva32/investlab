import { beforeEach, describe, expect, it, vi } from "vitest";
import { runWithDataOwner } from "@/infrastructure/auth/data-owner-context";
import { ApplicationError } from "@/backend/errors/application-error";

const state = vi.hoisted(() => ({
  getCategories: vi.fn(),
  getEntries: vi.fn(),
  createEntry: vi.fn(),
  updateEntry: vi.fn(),
  deleteEntry: vi.fn(),
  getOverview: vi.fn(),
  simulateCapacity: vi.fn(),
  closeMonth: vi.fn(),
  warn: vi.fn(),
  error: vi.fn(),
}));

vi.mock("@/backend/controllers/financial.controller", () => ({
  financialController: {
    getCategories: state.getCategories,
    getEntries: state.getEntries,
    createEntry: state.createEntry,
    updateEntry: state.updateEntry,
    deleteEntry: state.deleteEntry,
    getOverview: state.getOverview,
    simulateMonthlyCapacity: state.simulateCapacity,
    closeMonth: state.closeMonth,
  },
}));
vi.mock("@/infrastructure/logging/logger", () => ({
  logger: { warn: state.warn, error: state.error },
}));
vi.mock("@/infrastructure/logging/api-request", () => ({
  getApiRequestId: () => "request-test",
  withApiRequestLogging: (_method: string, _path: string, handler: unknown) =>
    handler,
}));

import { GET as getCategories } from "@/app/api/financial-categories/route";
import {
  DELETE as deleteEntries,
  GET as getEntries,
  PATCH as patchEntries,
  POST as postEntries,
} from "@/app/api/financial-entries/route";
import { GET as getOverview } from "@/app/api/finance-overview/route";
import { POST as postCapacity } from "@/app/api/finance-capacity/route";
import { POST as postClose } from "@/app/api/finance-close/route";

function request(method: string, path: string) {
  return new Request(`http://localhost${path}`, {
    method,
    ...(method === "GET" || method === "DELETE"
      ? {}
      : { body: "{}", headers: { "content-type": "application/json" } }),
  });
}

describe("financial API routes", () => {
  beforeEach(() => vi.resetAllMocks());

  it("delegates successful category and entry operations with safe error handling", async () => {
    const cases = [
      [
        getCategories,
        state.getCategories,
        "GET",
        "/api/financial-categories",
        "categories",
      ],
      [
        getEntries,
        state.getEntries,
        "GET",
        "/api/financial-entries?month=2026-10",
        "read",
      ],
      [
        postEntries,
        state.createEntry,
        "POST",
        "/api/financial-entries",
        "write",
      ],
      [
        patchEntries,
        state.updateEntry,
        "PATCH",
        "/api/financial-entries",
        "write",
      ],
      [
        deleteEntries,
        state.deleteEntry,
        "DELETE",
        "/api/financial-entries?id=entry-id",
        "write",
      ],
      [
        getOverview,
        state.getOverview,
        "GET",
        "/api/finance-overview?month=2026-10",
        "overview",
      ],
      [postClose, state.closeMonth, "POST", "/api/finance-close", "close"],
    ] as const;

    for (const [handler, controller, method, path, kind] of cases) {
      controller.mockResolvedValueOnce(Response.json({ ok: true }));
      const response = await handler(request(method, path));
      expect(response.status).toBe(200);
      if (kind === "read") {
        const month = new URL(`http://localhost${path}`).searchParams.get(
          "month",
        );
        expect(controller).toHaveBeenCalledWith(month, "request-test");
      } else if (kind === "categories") {
        expect(controller).toHaveBeenCalledWith("request-test");
      } else if (kind === "overview") {
        expect(controller).toHaveBeenCalledWith("2026-10", "request-test");
      } else if (kind === "close") {
        expect(controller).toHaveBeenCalledWith({}, "request-test");
      } else if (method === "DELETE") {
        expect(controller).toHaveBeenCalledWith(
          new URL(`http://localhost${path}`).searchParams.get("id"),
          "request-test",
        );
      } else {
        expect(controller).toHaveBeenCalledWith({}, "request-test");
      }
    }
  });

  it("rejects a cached owner scope if support or authentication switched the effective data owner", async () => {
    const req = new Request(
      "http://localhost/api/finance-overview?month=2026-10",
      {
        headers: { "x-finance-expected-owner": "own-account" },
      },
    );
    const mismatch = await runWithDataOwner("support-target", () =>
      getOverview(req),
    );
    expect(mismatch.status).toBe(403);
    expect(state.getOverview).not.toHaveBeenCalled();
    state.getOverview.mockResolvedValueOnce(
      Response.json({ month: "2026-10" }),
    );
    const matching = await runWithDataOwner("own-account", () =>
      getOverview(req),
    );
    expect(matching.status).toBe(200);
    expect(state.getOverview).toHaveBeenCalledWith("2026-10", "request-test");
  });

  it("keeps expected and unexpected errors client-safe across each operation", async () => {
    const cases = [
      [
        getCategories,
        state.getCategories,
        "GET",
        "/api/financial-categories",
        "Não foi possível carregar as categorias.",
      ],
      [
        getEntries,
        state.getEntries,
        "GET",
        "/api/financial-entries?month=2026-10",
        "Não foi possível carregar os lançamentos.",
      ],
      [
        postEntries,
        state.createEntry,
        "POST",
        "/api/financial-entries",
        "Não foi possível salvar o lançamento.",
      ],
      [
        patchEntries,
        state.updateEntry,
        "PATCH",
        "/api/financial-entries",
        "Não foi possível salvar o lançamento.",
      ],
      [
        deleteEntries,
        state.deleteEntry,
        "DELETE",
        "/api/financial-entries?id=entry-id",
        "Não foi possível salvar o lançamento.",
      ],
      [
        getOverview,
        state.getOverview,
        "GET",
        "/api/finance-overview?month=2026-10",
        "Não foi possível carregar o resumo financeiro.",
      ],
      [
        postClose,
        state.closeMonth,
        "POST",
        "/api/finance-close",
        "Não foi possível fechar o mês financeiro.",
      ],
    ] as const;

    const capacityRequest = new Request(
      "http://localhost/api/finance-capacity",
      {
        method: "POST",
        body: JSON.stringify({
          month: "2026-12",
          incomeCents: "800000",
          expenseCents: "600000",
        }),
        headers: { "content-type": "application/json" },
      },
    );
    state.simulateCapacity.mockResolvedValueOnce(Response.json({ ok: true }));
    expect((await postCapacity(capacityRequest)).status).toBe(200);
    expect(state.simulateCapacity).toHaveBeenCalledWith(
      {
        month: "2026-12",
        incomeCents: "800000",
        expenseCents: "600000",
      },
      "request-test",
    );

    for (const [handler, controller, method, path, fallback] of cases) {
      controller.mockRejectedValueOnce(
        new ApplicationError("Dados inválidos.", 400),
      );
      const expected = await handler(request(method, path));
      expect(expected.status).toBe(400);
      expect(await expected.json()).toEqual({ message: "Dados inválidos." });
      expect(state.warn).toHaveBeenCalled();

      controller.mockRejectedValueOnce(new Error("private database details"));
      const unexpected = await handler(request(method, path));
      expect(unexpected.status).toBe(500);
      expect(await unexpected.json()).toEqual({ message: fallback });
      expect(state.error).toHaveBeenCalled();
    }

    state.simulateCapacity.mockRejectedValueOnce(
      new ApplicationError("Dados inválidos.", 400),
    );
    const expectedCapacity = await postCapacity(
      new Request("http://localhost/api/finance-capacity", {
        method: "POST",
        body: JSON.stringify({
          month: "2026-12",
          incomeCents: "800000",
          expenseCents: "600000",
        }),
        headers: { "content-type": "application/json" },
      }),
    );
    expect(expectedCapacity.status).toBe(400);
    expect(await expectedCapacity.json()).toEqual({
      message: "Dados inválidos.",
    });
    expect(state.warn).toHaveBeenCalled();

    state.simulateCapacity.mockRejectedValueOnce(
      new Error("private database details"),
    );
    const unexpectedCapacity = await postCapacity(
      new Request("http://localhost/api/finance-capacity", {
        method: "POST",
        body: JSON.stringify({
          month: "2026-12",
          incomeCents: "800000",
          expenseCents: "600000",
        }),
        headers: { "content-type": "application/json" },
      }),
    );
    expect(unexpectedCapacity.status).toBe(500);
    expect(await unexpectedCapacity.json()).toEqual({
      message: "Não foi possível simular a capacidade mensal.",
    });
    expect(state.error).toHaveBeenCalled();
  });
});
