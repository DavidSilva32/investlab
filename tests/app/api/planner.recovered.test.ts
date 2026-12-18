import { beforeEach, describe, expect, it, vi } from "vitest";
const m = vi.hoisted(() => ({
  user: vi.fn(),
  terms: vi.fn(),
  listWorkspace: vi.fn(),
  listConsent: vi.fn(),
  canUseWorkspace: vi.fn(),
  invite: vi.fn(),
  previewInvite: vi.fn(),
  accept: vi.fn(),
  revoke: vi.fn(),
  setContact: vi.fn(),
  withAuthorizedClient: vi.fn(),
  listGoals: vi.fn(),
  contribution: vi.fn(),
  target: vi.fn(),
  monthly: vi.fn(),
  owner: vi.fn(),
}));
vi.mock("@/infrastructure/auth/authorization", () => ({
  getAuthenticatedUser: m.user,
}));
vi.mock("@/backend/services/privacy-center.service", () => ({
  privacyCenterService: { hasAcceptedCurrentTerms: m.terms },
}));
vi.mock("@/backend/services/billing.service", () => ({ billingService: {} }));
vi.mock("@/backend/services/portfolio.service", () => ({
  portfolioService: { getMonthlyReview: m.monthly },
}));
vi.mock("@/infrastructure/database/client", () => ({
  getDatabaseClient: () => ({
    select: () => ({ from: () => ({ where: m.owner }) }),
  }),
}));
vi.mock("@/backend/repositories/planner.repository", () => ({
  plannerRepository: m,
}));
vi.mock("@/backend/repositories/monthly-contribution.repository", () => ({
  monthlyContributionRepository: { read: m.contribution, readTarget: m.target },
}));
import { GET, POST, DELETE } from "@/app/api/planner/route";
import {
  GET as consentGet,
  POST as consentPost,
  DELETE as consentDelete,
} from "@/app/api/planner-consent/route";
import { getDataOwnerId } from "@/infrastructure/auth/data-owner-context";
import { ApplicationError } from "@/backend/errors/application-error";

const path = "https://investlab.test/api/planner";
const id = "d5536890-b77d-4c7f-841a-1c013b85b347";
const code = "A".repeat(32);
const actor = {
  id: "planner",
  accountStatus: "ACTIVE",
  role: "USER",
  email: "account@example.test",
};
const get = (id?: string) =>
  GET(new Request(id === undefined ? path : path + "?id=" + id));
const req = (
  method: string,
  data: unknown,
  raw = false,
  format = "application/json",
) =>
  new Request(path, {
    method,
    headers: { "Content-Type": format },
    body: raw ? String(data) : JSON.stringify(data),
  });
const post = (body: unknown) => POST(req("POST", body));
const revoke = (id: string) => DELETE(req("DELETE", { id }));
const consent = (body: unknown) => consentPost(req("POST", body));
const point = {
  referenceDate: "2026-11-30",
  knownValueCents: "100",
  positionCount: 2,
  sources: ["B3"],
  sourceReferences: [{ source: "B3", referenceDate: "2026-11-30" }],
};
const read = (
  value: unknown = point,
  complete = true,
  lastReview: unknown = null,
  privateData: Record<string, unknown> = {},
) => {
  const update = vi.fn();
  const tx = {
    update: () => ({
      set: update.mockReturnValue({
        where: vi.fn().mockResolvedValue(undefined),
      }),
    }),
  };
  m.withAuthorizedClient.mockImplementation(async (owner, _id, handler) => {
    expect(owner).toBe("planner");
    return handler(
      {
        clientId: "client",
        name: "Pessoa fictícia",
        email: null,
        whatsapp: null,
        lastReview,
        meetingDate: null,
        ...privateData,
      },
      tx,
    );
  });
  m.monthly.mockImplementation(async (...args) => {
    args[5]([{ label: "Renda fixa", valueCents: "100" }]);
    expect(getDataOwnerId()).toBe("client");
    return {
      current: value,
      selectedPeriod: "2026-11",
      history: complete
        ? [{ period: "2026-11", completeness: "complete" }]
        : [],
    };
  });
  m.listGoals.mockResolvedValue([
    {
      id: "goal-1",
      name: "Viagem",
      progressCents: "300",
      observedOn: "2026-11-30",
    },
  ]);
  return update;
};

beforeEach(() => {
  vi.resetAllMocks();
  m.user.mockResolvedValue(actor);
  m.terms.mockResolvedValue(true);
  m.canUseWorkspace.mockResolvedValue(true);
  m.owner.mockResolvedValue([{ email: actor.email }]);
  m.contribution.mockImplementation(async () => {
    expect(getDataOwnerId()).toBe("client");
    return null;
  });
});
describe("planner API", () => {
  it("reads the customer's recorded aporte only inside the authorized linked lookup", async () => {
    m.withAuthorizedClient.mockResolvedValueOnce(null);
    expect((await get(id)).status).toBe(404);
    expect(m.contribution).not.toHaveBeenCalled();
    read();
    const empty = await (await get(id)).json();
    expect(empty).toMatchObject({
      contribution: null,
      contributionMonth: expect.stringMatching(/^\d{4}-\d{2}$/),
    });
    m.contribution.mockResolvedValueOnce({
      amountCents: "0",
      source: "client_reported",
      month: empty.contributionMonth,
      confirmedAt: "2026-11-01T00:00:00.000Z",
    });
    expect(await (await get(id)).json()).toMatchObject({
      contribution: { amountCents: "0" },
    });
  });
  it("captures only the saved review month under the linked customer and never backfills an old review", async () => {
    const update = read({ ...point, referenceDate: "2025-10-31" });
    const saved = {
      month: "2025-10",
      amountCents: "0",
      source: "client_reported",
      confirmedAt: "2025-10-31T12:00:00Z",
    };
    m.contribution.mockImplementation(async (month) => {
      expect(getDataOwnerId()).toBe("client");
      return month === saved.month ? saved : null;
    });
    expect((await post({ action: "review", id })).status).toBe(200);
    expect(update.mock.calls[0][0].lastReview).toMatchObject({
      contributionAtReview: saved,
    });
    const count = m.contribution.mock.calls.length;
    read({ ...point, referenceDate: "2025-10-31" }, true, {
      referenceDate: "2025-10-31",
      knownValueCents: "100",
      complete: true,
    });
    expect(await (await get(id)).json()).toMatchObject({
      contributionComparison: { previous: null, wasCaptured: false },
    });
    expect(m.contribution.mock.calls.length).toBe(count + 1);
  });
  it("reuses the current declared amount when saving a review for the same month", async () => {
    const same = new Intl.DateTimeFormat("sv-SE", {
      timeZone: "America/Sao_Paulo",
      year: "numeric",
      month: "2-digit",
    }).format(new Date());
    const update = read({ ...point, referenceDate: same + "-01" });
    const current = {
      month: same,
      amountCents: "0",
      source: "client_reported",
      confirmedAt: "2025-10-31T12:00:00Z",
    };
    m.contribution.mockResolvedValueOnce(current);
    const reply = await post({ action: "review", id });
    expect(await reply.json()).toMatchObject({ contributionComparison: null });
    expect(m.contribution).toHaveBeenCalledTimes(1);
    expect(update.mock.calls[0][0].lastReview).toMatchObject({
      contributionAtReview: current,
    });
  });
  it("protects reads and never caches data", async () => {
    m.user.mockResolvedValueOnce(null);
    expect((await get()).status).toBe(401);
    m.terms.mockResolvedValueOnce(false);
    expect((await get()).status).toBe(428);
    m.listWorkspace.mockResolvedValueOnce({ own: [], sharedWith: [] });
    expect((await get()).headers.get("Cache-Control")).toBe("no-store");
    expect(m.listWorkspace).toHaveBeenCalledWith("planner");
    expect((await get("invalid")).status).toBe(404);
    m.withAuthorizedClient.mockResolvedValueOnce(null);
    expect((await get(id)).status).toBe(404);
    expect(m.monthly).not.toHaveBeenCalled();
    m.listWorkspace.mockRejectedValueOnce(new Error("db"));
    expect((await get()).status).toBe(503);
  });
  it("uses the authorized owner scope and reports only observed data", async () => {
    read();
    const data = await (await get(id)).json();
    expect(data).toMatchObject({
      current: { complete: true, knownValueCents: "100" },
      previous: null,
      positionCount: 2,
    });
    expect(data.draft).toContain("Não há base comparável");
    read(null, false);
    expect(await (await get(id)).json()).toMatchObject({
      current: null,
      sourceReferences: [],
      positionCount: null,
    });
  });
  it("validates inputs, invitation source, recipient and one-time decision", async () => {
    expect((await POST(new Request(path, { method: "POST" }))).status).toBe(
      415,
    );
    expect((await POST(req("POST", "bad", true))).status).toBe(400);
    expect((await consent({ action: "accept", code })).status).toBe(400);
    m.invite.mockResolvedValueOnce({ code });
    expect(
      (await post({ action: "invite", email: "client@example.test" })).status,
    ).toBe(201);
    expect(m.invite).toHaveBeenCalledWith(
      "planner",
      "client@example.test",
      actor.email,
    );
    m.invite.mockRejectedValueOnce(new Error("db"));
    expect(
      (await post({ action: "invite", email: "client@example.test" })).status,
    ).toBe(503);
    m.invite.mockRejectedValueOnce(
      new ApplicationError("Use outro email", 400),
    );
    expect((await post({ action: "invite", email: actor.email })).status).toBe(
      400,
    );
    for (const invalid of [
      null,
      { ...actor, id: "another" },
      { ...actor, accountStatus: "PENDING" },
    ]) {
      m.user.mockResolvedValueOnce(actor).mockResolvedValueOnce(invalid);
      expect((await consent({ action: "preview", code })).status).toBe(403);
      m.user.mockResolvedValueOnce(actor).mockResolvedValueOnce(invalid);
      expect(
        (await post({ action: "invite", email: "client@example.test" })).status,
      ).toBe(403);
    }
    m.owner.mockResolvedValueOnce([]);
    expect(
      (await post({ action: "invite", email: "client@example.test" })).status,
    ).toBe(404);
    expect((await consent({ action: "preview", code })).status).toBe(404);
    m.previewInvite.mockResolvedValue({
      plannerName: "Fictício",
      plannerEmail: "planner@example.test",
    });
    expect(
      await (await consent({ action: "preview", code })).json(),
    ).toHaveProperty("plannerName", "Fictício");
    m.accept.mockResolvedValueOnce([]).mockResolvedValueOnce([{ id }]);
    expect(
      (await consent({ action: "accept", code, consent: true })).status,
    ).toBe(404);
    expect(
      (await consent({ action: "accept", code, consent: true })).status,
    ).toBe(200);
  });
  it("saves review only with an authorized observation and scopes meetings and contact", async () => {
    m.withAuthorizedClient
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(null);
    expect((await post({ action: "review", id })).status).toBe(404);
    expect((await post({ action: "meeting", id, date: null })).status).toBe(
      404,
    );
    const update = read();
    const checked = await (await post({ action: "review", id })).json();
    expect(checked.previous).toEqual(checked.current);
    expect(update).toHaveBeenCalledWith({
      lastReview: expect.objectContaining({
        referenceDate: "2026-11-30",
        allocation: [{ label: "Renda fixa", valueCents: "100" }],
        goalObservations: [
          { id: "goal-1", progressCents: "300", observedOn: "2026-11-30" },
        ],
      }),
    });
    expect(
      (await post({ action: "meeting", id, date: "2026-12-19" })).status,
    ).toBe(200);
    expect(update).toHaveBeenLastCalledWith({ meetingDate: "2026-12-19" });
    read(null, false);
    expect((await post({ action: "review", id })).status).toBe(422);
    expect(
      (
        await consent({
          action: "contact",
          email: null,
          whatsapp: "5521999999999",
        })
      ).status,
    ).toBe(200);
    expect(m.setContact).toHaveBeenCalledWith("planner", {
      email: null,
      whatsapp: "5521999999999",
    });
    m.setContact.mockRejectedValueOnce(new Error("db"));
    expect(
      (await consent({ action: "contact", email: null, whatsapp: null }))
        .status,
    ).toBe(503);
  });
  it("keeps valid revocation available after expiry", async () => {
    expect((await DELETE(new Request(path, { method: "DELETE" }))).status).toBe(
      415,
    );
    expect((await DELETE(req("DELETE", "bad", true))).status).toBe(400);
    expect((await revoke("bad")).status).toBe(400);
    m.revoke
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ id }])
      .mockRejectedValueOnce(new Error("db"));
    expect((await revoke(id)).status).toBe(404);
    m.user.mockResolvedValueOnce({ ...actor, betaExpiresAt: new Date(0) });
    expect((await revoke(id)).status).toBe(200);
    expect((await revoke(id)).status).toBe(503);
  });
  it("denies ungranted planner methods but allows ordinary owner consent", async () => {
    m.canUseWorkspace.mockResolvedValue(false);
    expect((await get()).status).toBe(403);
    expect(
      (await post({ action: "invite", email: "client@example.test" })).status,
    ).toBe(403);
    expect((await revoke(id)).status).toBe(403);
    expect(m.listWorkspace).not.toHaveBeenCalled();
    expect(m.invite).not.toHaveBeenCalled();
    m.listConsent.mockResolvedValue({
      sharedWith: [],
      contact: { email: null, whatsapp: null },
    });
    expect(await (await consentGet(new Request(path))).json()).toHaveProperty(
      "sharedWith",
      [],
    );
    m.listConsent.mockRejectedValueOnce(new Error("db"));
    expect((await consentGet(new Request(path))).status).toBe(503);
    m.previewInvite.mockResolvedValue({ plannerName: "Fictício" });
    m.accept.mockResolvedValue([{ id }]);
    expect(
      (await consent({ action: "accept", code, consent: true })).status,
    ).toBe(200);
    expect(m.accept).toHaveBeenCalledWith("planner", actor.email, code);
    expect(
      (await consentPost(new Request(path, { method: "POST" }))).status,
    ).toBe(415);
    expect((await consentPost(req("POST", "bad", true))).status).toBe(400);
    expect(
      (await consentDelete(new Request(path, { method: "DELETE" }))).status,
    ).toBe(415);
    expect((await consentDelete(req("DELETE", "bad", true))).status).toBe(400);
    m.revoke.mockResolvedValueOnce([]);
    expect((await consentDelete(req("DELETE", { id }))).status).toBe(404);
    m.revoke
      .mockResolvedValueOnce([{ id }])
      .mockRejectedValueOnce(new Error("db"));
    expect((await consentDelete(req("DELETE", { id }))).status).toBe(200);
    expect(m.revoke).toHaveBeenCalledWith("planner", id, "client");
    expect((await consentDelete(req("DELETE", { id }))).status).toBe(503);
  });
  it("fails closed if workspace grant lookup is unavailable", async () => {
    m.canUseWorkspace.mockRejectedValue(new Error("db"));
    expect((await get()).status).toBe(503);
    expect(
      (await post({ action: "invite", email: "client@example.test" })).status,
    ).toBe(503);
    expect((await revoke(id)).status).toBe(503);
  });
});

it("stores private follow-ups, archives an immutable copy, and rejects revoked access", async () => {
  const next = { text: "Revisar meta", dueDate: null, completed: false };
  const save = { action: "save-next-action", id, next };
  const archive = {
    action: "archive-meeting-summary",
    id,
    summary: "Resumo revisado",
  };
  m.canUseWorkspace.mockResolvedValue(true);
  m.withAuthorizedClient
    .mockResolvedValueOnce(null)
    .mockResolvedValueOnce(null);
  expect((await post(save)).status).toBe(404);
  expect((await post(archive)).status).toBe(404);
  expect((await post({ ...save, next: { ...next, text: "   " } })).status).toBe(
    400,
  );
  expect((await post({ ...archive, summary: "x".repeat(10001) })).status).toBe(
    400,
  );

  const previous = [
    {
      id: "older",
      savedAt: "2026-01-01T12:00:00Z",
      summary: "Anterior",
      nextAction: null,
    },
  ];
  const update = read(point, true, null, {
    privateNextAction: next,
    privateMeetingHistory: previous,
  });
  expect((await post(save)).status).toBe(200);
  expect(update).toHaveBeenCalledWith({
    privateNextAction: { ...next, revision: expect.any(String) },
  });
  expect((await post(archive)).status).toBe(200);
  expect(update).toHaveBeenLastCalledWith({
    privateMeetingHistory: [
      {
        id: expect.any(String),
        savedAt: expect.any(String),
        summary: archive.summary,
        nextAction: next,
      },
      ...previous,
    ],
  });
  expect(await (await get(id)).json()).toMatchObject({
    nextAction: next,
    meetingHistory: previous,
  });
  read(point);
  expect((await post(archive)).status).toBe(200);
});

it("validates three private actions, rejects stale or revoked writes, and preserves extras for old writers", async () => {
  const secondary = {
    text: "Separar extrato",
    dueDate: "2026-12-19",
    completed: false,
    responsible: "client",
  };
  const next = {
    text: "Revisar meta",
    dueDate: null,
    completed: false,
    responsible: "planner",
    additional: [secondary, { ...secondary, text: "Revisar orçamento" }],
  };
  const save = {
    action: "save-next-actions",
    id,
    next,
    expectedRevision: null,
  };
  const archive = {
    action: "archive-meeting-summary",
    id,
    summary: "Revisão de dezembro",
  };
  const rev = "4da0f69d-c864-44ac-85d8-c2008de6af70";
  m.withAuthorizedClient.mockResolvedValueOnce(null);
  expect((await post(save)).status).toBe(404);
  expect(
    (
      await post({
        ...save,
        next: { ...next, additional: [...next.additional, secondary] },
      })
    ).status,
  ).toBe(400);
  expect(
    (await post({ ...save, next: { ...next, responsible: "nome real" } }))
      .status,
  ).toBe(400);

  const noPrior = read(point);
  expect((await post(save)).status).toBe(200);
  expect(noPrior).toHaveBeenCalledWith({
    privateNextAction: { ...next, revision: expect.any(String) },
  });

  const structured = { ...next, revision: rev };
  const older = {
    id: "old-meeting",
    savedAt: "2026-11-01T00:00:00Z",
    summary: "Revisão anterior",
    nextAction: { text: "Ação antiga", completed: true, dueDate: null },
  };
  const update = read(point, true, null, {
    privateNextAction: structured,
    privateMeetingHistory: [older],
  });
  expect((await post(save)).status).toBe(409);
  expect(update).not.toHaveBeenCalled();
  const success = await post({ ...save, expectedRevision: rev });
  expect(success.status).toBe(200);
  expect((await success.json()).revision).toEqual(expect.any(String));
  expect(update).toHaveBeenCalledWith({
    privateNextAction: { ...next, revision: expect.any(String) },
  });
  const oldSave = { text: "Texto atualizado", dueDate: null, completed: true };
  expect(
    (await post({ action: "save-next-action", id, next: oldSave })).status,
  ).toBe(200);
  expect(update).toHaveBeenCalledWith({
    privateNextAction: {
      ...structured,
      ...oldSave,
      revision: expect.any(String),
    },
  });
  expect((await post(archive)).status).toBe(200);
  expect(update).toHaveBeenLastCalledWith({
    privateMeetingHistory: [
      {
        id: expect.any(String),
        savedAt: expect.any(String),
        summary: archive.summary,
        nextAction: structured,
      },
      older,
    ],
  });
});
