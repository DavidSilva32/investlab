import { afterEach, describe, expect, it, vi } from "vitest";

import { logger } from "@/infrastructure/logging/logger";

const requestId = "64df639f-7a46-4a0e-8a50-26f8985ffdf5";

describe("logger", () => {
  afterEach(() => vi.restoreAllMocks());

  it("writes structured info and warn events with safe diagnostic fields", () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => undefined);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    logger.withContext({ requestId, serverRequestId: requestId }, () =>
      logger.info("import_started", {
        requestId,
        method: "POST",
        module: "imports",
        durationMs: 124,
        status: 200,
        rows: 3,
        available: false,
      }),
    );
    logger.warn("import_rejected", {
      reason: "unauthenticated",
      status: "failed",
    });
    expect(JSON.parse(info.mock.calls[0][0])).toMatchObject({
      level: "info",
      event: "import_started",
      requestId,
      method: "POST",
      module: "imports",
      durationMs: 124,
      status: 200,
      rows: 3,
      available: false,
      timestamp: expect.any(String),
    });
    expect(JSON.parse(warn.mock.calls[0][0])).toMatchObject({
      level: "warn",
      event: "import_rejected",
      reason: "unauthenticated",
      status: "failed",
    });
  });

  it("serializes only an allowlisted error type, never a message, stack, params or cause", () => {
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined);
    const error = Object.assign(
      new TypeError("SQL fixture with user@example.test", {
        cause: new Error("private fixture"),
      }),
      { parameters: ["fixture-secret"] },
    );
    logger.error("import_failed", { error, errorType: "TypeError" });

    const raw = consoleError.mock.calls[0][0];
    expect(JSON.parse(raw)).toMatchObject({
      level: "error",
      event: "import_failed",
      errorType: "TypeError",
      error: { type: "TypeError" },
    });
    expect(raw).not.toMatch(
      /fixture|@example\.test|message|stack|cause|parameters/,
    );
  });

  it("does not serialize non-Error values as error details", () => {
    const error = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined);
    logger.error("import_failed", { error: "internal value" });
    expect(JSON.parse(error.mock.calls[0][0])).not.toHaveProperty("error");
  });

  it("filters contextual and nested data and keeps custom IDs correlatable without logging them", async () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => undefined);
    await logger.withContext(
      {
        requestId: "id-from-client-123",
        actorUserId: "synthetic-actor",
        headers: { authorization: "fixture-token" },
        level: "spoofed",
      },
      async () => {
        await Promise.resolve();
        logger.info("service_completed", {
          targetUserId: "synthetic-target",
          cnpj: "12345678901234",
          context: { balance: 98765.43 },
          event: "spoofed",
          route: "/api/private/synthetic-target",
        });
        logger.info("service_completed");
      },
    );

    const [first, second] = info.mock.calls.map(([value]) => JSON.parse(value));
    expect(first).toMatchObject({
      level: "info",
      event: "service_completed",
      requestId: expect.stringMatching(/^trace-[0-9a-f]{24}$/),
    });
    expect(second.requestId).toBe(first.requestId);
    expect(info.mock.calls[0][0]).not.toMatch(
      /synthetic|fixture|spoofed|id-from-client|12345678901234|98765/,
    );
  });

  it("drops malformed diagnostics and normalizes unknown error types and event names", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const custom = new Error("private fixture");
    custom.name = "private@example.test";
    logger.warn("private@example.test", {
      requestId: "x".repeat(129),
      method: "TRACE",
      module: "fixture",
      rows: "private",
      positions: Number.NaN,
      durationMs: -1,
      available: 1,
      errorType: custom.name,
      error: custom,
    });
    logger.warn("second_event", { errorType: 123, status: "private-fixture" });

    const first = JSON.parse(warn.mock.calls[0][0]);
    expect(first).toEqual({
      level: "warn",
      event: "unclassified_event",
      timestamp: expect.any(String),
      errorType: "UnknownError",
      error: { type: "UnknownError" },
    });
    expect(JSON.parse(warn.mock.calls[1][0]).errorType).toBe("UnknownError");
    expect(JSON.parse(warn.mock.calls[1][0])).not.toHaveProperty("status");
  });
});
