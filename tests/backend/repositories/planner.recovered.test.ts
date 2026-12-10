import { beforeEach, describe, expect, it, vi } from "vitest";
import { SQL } from "drizzle-orm";
const m = vi.hoisted(() => ({
  write: vi.fn(),
  returned: vi.fn(),
  onConflict: vi.fn(),
  read: vi.fn(),
  goals: vi.fn(),
  refs: vi.fn(),
  lock: vi.fn(),
}));
vi.mock("@/infrastructure/database/client", () => {
  const read = {
    where: vi.fn().mockReturnThis(),
    innerJoin: vi.fn().mockReturnThis(),
    orderBy: m.read,
    for: (mode: string) => (mode === "share" ? read : m.lock()),
    then: (r: (value: unknown) => void) => r(m.read()),
  };
  const db = {
    select: () => ({ from: () => read }),
    insert: () => ({
      values: (value: unknown) => {
        m.write(value);
        return { onConflictDoUpdate: m.onConflict };
      },
    }),
    update: () => ({
      set: (value: unknown) => {
        m.write(value);
        return { where: () => ({ returning: m.returned }) };
      },
    }),
    then: (resolve: (arg: unknown) => void) => resolve([]),
    transaction: <T>(op: (tx: unknown) => Promise<T>) => op(db),
  };
  return { getDatabaseClient: () => db };
});
import {
  canonicalPlannerEmail,
  plannerRepository as r,
} from "@/backend/repositories/planner.repository";
const code = "A".repeat(32);
beforeEach(() => {
  vi.clearAllMocks();
  m.read.mockReset().mockReturnValue([]);
  m.refs.mockReset().mockResolvedValue([]);
  m.lock.mockReset().mockResolvedValue([]);
  m.returned.mockReset().mockResolvedValue([]);
});
describe("planner repository", () => {
  it("hashes a time-limited email-bound invitation", async () => {
    expect(await r.canUseWorkspace("a")).toBe(false);
    m.read.mockReturnValueOnce([{ userId: "a" }]);
    expect(await r.canUseWorkspace("a")).toBe(true);
    expect(canonicalPlannerEmail(" A@EXAMPLE.TEST ")).toBe("a@example.test");
    await expect(
      r.invite("a", "A@example.test", "a@example.test"),
    ).rejects.toMatchObject({ statusCode: 400 });
    const result = await r.invite("a", " B@example.test ", "a@example.test");
    expect(result.code).toHaveLength(32);
    expect(result.expiresAt.getTime()).toBeGreaterThan(Date.now());
    expect(m.write).toHaveBeenCalledWith(
      expect.objectContaining({
        plannerId: "a",
        inviteEmail: "b@example.test",
        inviteHash: expect.stringMatching(/^[0-9a-f]{64}$/),
      }),
    );
    expect(m.write.mock.calls[0][0].inviteHash).not.toBe(result.code);
  });
  it("previews and consumes once; duplicate pairs fail without claiming success", async () => {
    m.read.mockReturnValueOnce([{ plannerName: "Fictício" }]);
    expect(await r.previewInvite("a@example.test", code)).toEqual({
      plannerName: "Fictício",
    });
    expect(await r.previewInvite("a@example.test", code)).toBeUndefined();
    m.returned.mockResolvedValueOnce([{ id: "x" }]);
    expect(await r.accept("b", "b@example.test", code)).toEqual([{ id: "x" }]);
    expect(m.write).toHaveBeenCalledWith(
      expect.objectContaining({
        clientId: "b",
        acceptedAt: expect.any(Date),
        inviteHash: null,
      }),
    );
    m.returned
      .mockRejectedValueOnce({ cause: { code: "23505" } })
      .mockRejectedValueOnce(new Error("db"));
    expect(await r.accept("b", "b@example.test", code)).toEqual([]);
    await expect(r.accept("b", "b@example.test", code)).rejects.toThrow("db");
  });
  it("erases the financial baseline on revoke", async () => {
    m.returned.mockResolvedValueOnce([{ id: "x" }]);
    expect(await r.revoke("b", "x", "client")).toEqual([{ id: "x" }]);
    expect(await r.revoke("b", "x", "planner")).toEqual([]);
    expect(m.write).toHaveBeenCalledWith({
      revokedAt: expect.any(Date),
      inviteHash: null,
      lastReview: null,
      meetingDate: null,
      privateNextAction: null,
      privateMeetingHistory: null,
    });
  });
  it("reads and stores optional contact details", async () => {
    expect(await r.listWorkspace("b")).toEqual({ own: [] });
    expect(await r.listConsent("b")).toEqual({
      sharedWith: [],
      contact: { email: null, whatsapp: null },
    });
    m.read
      .mockReturnValueOnce([{ name: "Fictício" }])
      .mockReturnValueOnce([{ email: "share@example.test", whatsapp: null }]);
    expect(await r.listConsent("b")).toMatchObject({
      contact: { email: "share@example.test" },
    });
    await r.setContact("b", { email: null, whatsapp: "5521999999999" });
    expect(m.onConflict).toHaveBeenCalled();
  });
  it("opens only a locked authorized client and includes opt-in contact", async () => {
    const cb = vi.fn().mockResolvedValue("scope");
    expect(await r.withAuthorizedClient("a", "x", cb)).toBeNull();
    m.lock.mockResolvedValueOnce([{ clientId: null }]);
    expect(await r.withAuthorizedClient("a", "x", cb)).toBeNull();
    expect(cb).not.toHaveBeenCalled();
    m.lock.mockResolvedValue([
      { clientId: "b", name: "Fictício", lastReview: null, meetingDate: null },
    ]);
    expect(await r.withAuthorizedClient("a", "x", cb)).toBe("scope");
    expect(cb).toHaveBeenCalledWith(
      expect.objectContaining({ clientId: "b", email: null, whatsapp: null }),
      expect.any(Object),
    );
    m.read.mockReturnValueOnce([
      { email: "share@example.test", whatsapp: "5521999999999" },
    ]);
    expect(await r.withAuthorizedClient("a", "x", cb)).toBe("scope");
    expect(cb).toHaveBeenLastCalledWith(
      expect.objectContaining({
        clientId: "b",
        email: "share@example.test",
        whatsapp: "5521999999999",
      }),
      expect.any(Object),
    );
  });
  it("retains real zero and missing balance in goals without mixing clients", async () => {
    m.goals.mockResolvedValueOnce([
      { id: "goal", name: "Reserva" },
      { id: "other", name: "Viagem" },
    ]);
    m.refs.mockResolvedValueOnce([
      { objectiveId: "goal", progressCents: "0", observedOn: "2026-11-30" },
    ]);
    const reader = {
      select: () => ({ from: () => ({ where: () => ({ orderBy: m.goals }) }) }),
      selectDistinctOn: () => ({
        from: () => ({
          innerJoin: () => ({ where: () => ({ orderBy: m.refs }) }),
        }),
      }),
    } as unknown as Parameters<typeof r.listGoals>[1];
    expect(await r.listGoals("b", reader)).toEqual([
      {
        id: "goal",
        name: "Reserva",
        progressCents: "0",
        observedOn: "2026-11-30",
      },
      { id: "other", name: "Viagem", progressCents: null, observedOn: null },
    ]);
  });
});

it("projects only month-scoped indicators and leaves invitations neutral", async () => {
  m.read.mockReturnValueOnce([
    {
      id: "a",
      acceptedAt: new Date(),
      targetCents: "10000",
      contributionCents: "0",
      b3Date: "2020-01-01",
      manualDate: "2020-01-02",
    },
    {
      id: "b",
      acceptedAt: new Date(),
      targetCents: null,
      contributionCents: null,
      b3Date: "2020-01-01",
      manualDate: null,
    },
    {
      id: "c",
      acceptedAt: null,
      targetCents: null,
      contributionCents: null,
      b3Date: null,
      manualDate: null,
    },
  ]);
  const { own } = await r.listWorkspace("planner");
  expect(own).toMatchObject([
    {
      id: "a",
      monthlyTarget: {
        targetCents: "10000",
        contributionCents: "0",
        remainingCents: "10000",
      },
      reference: { source: "Valor informado", stale: true },
    },
    {
      id: "b",
      monthlyTarget: {
        targetCents: null,
        contributionCents: null,
        remainingCents: null,
      },
      reference: { source: "B3", stale: true },
    },
    { id: "c", monthlyTarget: null, reference: null },
  ]);
  expect(own[0]).not.toHaveProperty("targetCents");
});
