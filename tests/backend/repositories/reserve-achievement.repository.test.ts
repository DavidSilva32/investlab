import { beforeEach, describe, expect, it, vi } from "vitest";
import { runWithDataOwner } from "@/infrastructure/auth/data-owner-context";
import {
  achievementsAvailable,
  ReserveAchievementRepository,
} from "@/backend/repositories/reserve-achievement.repository";

const mocks = vi.hoisted(() => ({
  select: vi.fn(),
  update: vi.fn(),
  transaction: vi.fn(),
}));
vi.mock("@/infrastructure/database/client", () => ({
  getDatabaseClient: () => mocks,
}));

const repository = new ReserveAchievementRepository();
const key = "51ea6f8a-23c6-4d5d-98eb-78a6c13a326d";
const asOwner = <T>(operation: () => T) =>
  runWithDataOwner("owner-only", operation);

describe("Reserve achievements", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.unstubAllEnvs();
  });

  it("requires explicit server-only opt-in on Vercel production", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("VERCEL_ENV", "production");
    vi.stubEnv("INVESTLAB_ACHIEVEMENTS_ENABLED", undefined);
    expect(achievementsAvailable()).toBe(false);
    vi.stubEnv("INVESTLAB_ACHIEVEMENTS_ENABLED", "false");
    expect(achievementsAvailable()).toBe(false);
    vi.stubEnv("INVESTLAB_ACHIEVEMENTS_ENABLED", "true");
    expect(achievementsAvailable()).toBe(true);
    vi.stubEnv("NODE_ENV", "test");
    expect(achievementsAvailable()).toBe(false);
  });

  it("never opens previews or non-Vercel production even with opt-in", () => {
    vi.stubEnv("INVESTLAB_ACHIEVEMENTS_ENABLED", "true");
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("VERCEL_ENV", "preview");
    expect(achievementsAvailable()).toBe(false);
    vi.stubEnv("VERCEL_ENV", undefined);
    expect(achievementsAvailable()).toBe(false);
    vi.stubEnv("NODE_ENV", "test");
    vi.stubEnv("VERCEL_ENV", "development");
    expect(achievementsAvailable()).toBe(true);
  });

  it("distinguishes absent, pending, and claimed chosen badges", async () => {
    const where = vi
      .fn()
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([
        { code: "reserve-lighthouse", deliveryKey: null, frameEnabled: false },
      ])
      .mockResolvedValueOnce([
        { code: "reserve-lighthouse", deliveryKey: key, frameEnabled: true },
      ]);
    mocks.select.mockReturnValue({ from: () => ({ where }) });
    await expect(asOwner(() => repository.status())).resolves.toEqual({
      earned: false,
      pending: false,
      frameEnabled: false,
    });
    await expect(asOwner(() => repository.status())).resolves.toEqual({
      earned: true,
      pending: true,
      frameEnabled: false,
    });
    await expect(asOwner(() => repository.status())).resolves.toEqual({
      earned: true,
      pending: false,
      frameEnabled: true,
    });
    await expect(repository.status()).rejects.toThrow(
      "A data owner is required",
    );
  });

  it("returns known badges and timestamps without copying user IDs or values", async () => {
    const earnedAt = new Date("2026-12-06T06:00:00.000Z");
    const orderBy = vi.fn().mockResolvedValue([
      {
        code: "reserve-lighthouse",
        earnedAt,
        recognition: "crossing",
        frameEnabled: true,
      },
      {
        code: "first-month-reviewed",
        earnedAt,
        recognition: "first-verified",
        frameEnabled: false,
      },
      {
        code: "constructor",
        earnedAt,
        recognition: "first-verified",
        frameEnabled: false,
      },
    ]);
    mocks.select.mockReturnValue({
      from: () => ({ where: () => ({ orderBy }) }),
    });
    await expect(asOwner(() => repository.collection())).resolves.toEqual([
      {
        code: "reserve-lighthouse",
        earnedAt: earnedAt.toISOString(),
        recognition: "crossing",
        frameEnabled: true,
      },
      {
        code: "first-month-reviewed",
        earnedAt: earnedAt.toISOString(),
        recognition: "first-verified",
      },
    ]);
  });

  it("serializes delivering one badge and reuses a response token on retry", async () => {
    const next = {
      code: "first-month-reviewed",
      recognition: "first-verified",
    };
    const limit = vi
      .fn()
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([next])
      .mockResolvedValueOnce([next])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([]);
    const set = vi.fn(() => ({ where: vi.fn().mockResolvedValue(undefined) }));
    const execute = vi.fn().mockResolvedValue(undefined);
    const select = () => ({
      from: () => ({ where: () => ({ limit, orderBy: () => ({ limit }) }) }),
    });
    mocks.transaction.mockImplementation(async (fn) =>
      fn({ execute, select, update: () => ({ set }) }),
    );
    await expect(asOwner(() => repository.claim(key))).resolves.toEqual({
      achievement: "first-month-reviewed",
      recognition: "first-verified",
    });
    await expect(asOwner(() => repository.claim(key))).resolves.toEqual({
      achievement: "first-month-reviewed",
      recognition: "first-verified",
    });
    await expect(
      asOwner(() => repository.claim("25390acd-b68d-415f-bcea-b9647464c970")),
    ).resolves.toEqual({
      achievement: null,
    });
    expect(execute).toHaveBeenCalledTimes(3);
    expect(set).toHaveBeenCalledExactlyOnceWith({ deliveryKey: key });
  });

  it("opts into the frame only for a committed Reserve badge", async () => {
    const returning = vi
      .fn()
      .mockResolvedValueOnce([{ frameEnabled: true }])
      .mockResolvedValueOnce([]);
    const set = vi.fn(() => ({ where: () => ({ returning }) }));
    mocks.update.mockReturnValue({ set });
    await expect(asOwner(() => repository.chooseFrame(true))).resolves.toEqual({
      frameEnabled: true,
    });
    await expect(
      asOwner(() => repository.chooseFrame(false)),
    ).resolves.toBeNull();
    expect(set.mock.calls).toEqual([
      [{ frameEnabled: true }],
      [{ frameEnabled: false }],
    ]);
  });

  it("unlocks in the existing transaction using only owner and code, with conflicts a no-op", async () => {
    const onConflictDoNothing = vi.fn().mockResolvedValue(undefined);
    const values = vi.fn(() => ({ onConflictDoNothing }));
    const transaction = { insert: () => ({ values }) } as unknown as Parameters<
      typeof repository.unlock
    >[0];
    await asOwner(() => repository.unlock(transaction, "crossing"));
    expect(values).toHaveBeenCalledWith({
      userId: "owner-only",
      code: "reserve-lighthouse",
      recognition: "crossing",
      earnedAt: expect.anything(),
    });
    expect(onConflictDoNothing).toHaveBeenCalledOnce();
  });
});

it("tells the private host that a different pending badge follows on first claim and retry", async () => {
  const farol = { code: "reserve-lighthouse", recognition: "first-verified" };
  const wealth = { code: "wealth-50000", recognition: "first-verified" };
  const limit = vi
    .fn()
    .mockResolvedValueOnce([])
    .mockResolvedValueOnce([farol, wealth])
    .mockResolvedValueOnce([farol])
    .mockResolvedValueOnce([wealth]);
  const set = vi.fn(() => ({ where: vi.fn().mockResolvedValue(undefined) }));
  const select = () => ({
    from: () => ({ where: () => ({ limit, orderBy: () => ({ limit }) }) }),
  });
  mocks.transaction.mockImplementation(async (fn) =>
    fn({ execute: vi.fn(), select, update: () => ({ set }) }),
  );
  for (let i = 0; i < 2; i++)
    await expect(asOwner(() => repository.claim(key))).resolves.toEqual({
      achievement: "reserve-lighthouse",
      recognition: "first-verified",
      morePending: true,
    });
  expect(set).toHaveBeenCalledOnce();
});
