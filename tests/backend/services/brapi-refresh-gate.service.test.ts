import { expect, it, vi } from "vitest";
import { BrapiRefreshGateService } from "@/backend/services/brapi-refresh-gate.service";
import { ApplicationError } from "@/backend/errors/application-error";

function fixture() {
  const claimBrapiQuotes = vi.fn().mockResolvedValue("quote-slot");
  const getBrapiQuotesStatus = vi.fn().mockResolvedValue(null);
  const finishBrapiQuotes = vi.fn().mockResolvedValue(true);
  const gate = new BrapiRefreshGateService({
    claimBrapiQuotes,
    getBrapiQuotesStatus,
    finishBrapiQuotes,
  });
  return { gate, claimBrapiQuotes, getBrapiQuotesStatus, finishBrapiQuotes };
}

it.each([true, false])(
  "releases the BRAPI slot after work, storage updated = %s",
  async (saved) => {
    const { gate, finishBrapiQuotes } = fixture();
    await expect(
      gate.run(
        async () => saved,
        (value) => value,
      ),
    ).resolves.toBe(saved);
    expect(finishBrapiQuotes).toHaveBeenCalledWith(
      "quote-slot",
      saved
        ? { status: "COMPLETED" }
        : { status: "COMPLETED", recordSuccess: false },
    );
  },
);

it("rejects concurrent refreshes without using the provider again", async () => {
  const { gate, claimBrapiQuotes } = fixture();
  claimBrapiQuotes.mockResolvedValue(null);
  const operation = vi.fn();
  await expect(gate.run(operation)).rejects.toMatchObject({ statusCode: 409 });
  expect(operation).not.toHaveBeenCalled();
});

it("honors cooldown from the stored BRAPI status", async () => {
  const { gate, claimBrapiQuotes, getBrapiQuotesStatus } = fixture();
  claimBrapiQuotes.mockResolvedValue(null);
  getBrapiQuotesStatus.mockResolvedValue({
    retryAfter: new Date(Date.now() + 120000),
  });
  await expect(gate.run(vi.fn())).rejects.toMatchObject({
    statusCode: 429,
    retryAfterSeconds: 120,
  });
  getBrapiQuotesStatus.mockResolvedValue({ retryAfter: null });
  await expect(gate.run(vi.fn())).rejects.toMatchObject({ statusCode: 409 });
});

it.each([
  [new ApplicationError("Limite", 429, 42), true],
  [new ApplicationError("Falhou", 503), false],
  [new Error("Falhou"), false],
])(
  "records failed attempts and only applies an upstream cooldown for 429",
  async (error, cooldown) => {
    const { gate, finishBrapiQuotes } = fixture();
    const expected = cooldown ? expect.any(Date) : null;
    await expect(
      gate.run(async () => {
        throw error;
      }),
    ).rejects.toBe(error);
    expect(finishBrapiQuotes).toHaveBeenCalledWith("quote-slot", {
      status: "FAILED",
      retryAfter: expected,
    });
  },
);
