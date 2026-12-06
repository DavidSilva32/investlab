import { describe, expect, it } from "vitest";
import {
  deriveVerifiedExpenseLines,
  tallyConfirmedEssentialChoices,
  type MonthlyPaidEntry,
} from "@/lib/paid-essential-expense-review";

const entry = (patch: Partial<MonthlyPaidEntry> = {}): MonthlyPaidEntry => ({
  id: "essential-expense",
  account: "Banco fictício",
  kind: "EXPENSE",
  channel: "ACCOUNT",
  paidOn: "2026-11-09",
  amount: "35.00",
  description: "Mercado fictício",
  categoryId: "synthetic",
  reviewStatus: "NONE",
  cardSettlementStatus: null,
  ...patch,
});
const statement = {
  account: "BANCO FICTÍCIO",
  statementId: "statement-id",
  entryIds: ["essential-expense"],
  current: true,
};
const proof = (
  patch: Partial<Parameters<typeof deriveVerifiedExpenseLines>[0]> = {},
) =>
  deriveVerifiedExpenseLines({
    month: "2026-11",
    closedDeclaration: true,
    requiredBankAccounts: [" banco fictício "],
    bankReviews: [statement],
    entries: [entry()],
    relations: [],
    ...patch,
  });

describe("verified essential expenses", () => {
  it("derives a cent-exact positive row and accepts complete explicit choices only", () => {
    const output = proof();
    expect(output).toEqual({
      status: "reviewable",
      rows: [
        {
          entryId: "essential-expense",
          description: "Mercado fictício",
          paidOn: "2026-11-09",
          netPaidCents: "3500",
        },
      ],
    });
    if (output.status !== "reviewable") throw Error("proof missing");
    expect(
      tallyConfirmedEssentialChoices(output.rows, [
        { entryId: "essential-expense", classification: "essential" },
      ]),
    ).toBe(3500n);
    expect(
      tallyConfirmedEssentialChoices(output.rows, [
        { entryId: "essential-expense", classification: "not-essential" },
      ]),
    ).toBe(0n);
    expect(
      tallyConfirmedEssentialChoices(output.rows, [
        { entryId: "elsewhere", classification: "essential" },
      ]),
    ).toBeNull();
    expect(tallyConfirmedEssentialChoices(output.rows, [])).toBeNull();
  });

  it("requires declaration and every confirmed bank's current fully linked ledger", () => {
    expect(proof({ closedDeclaration: false })).toMatchObject({
      status: "blocked",
      reason: expect.stringMatching(/Declare/),
    });
    expect(proof({ requiredBankAccounts: [] })).toMatchObject({
      status: "blocked",
      reason: expect.stringMatching(/Não há conta/),
    });
    expect(
      proof({ requiredBankAccounts: ["Banco fictício", "Novidade"] }),
    ).toMatchObject({
      status: "blocked",
      reason: expect.stringMatching(/conferência atual/),
    });
    expect(
      proof({ bankReviews: [{ ...statement, current: false }] }),
    ).toMatchObject({
      status: "blocked",
      reason: expect.stringMatching(/conferência atual/),
    });
    expect(
      proof({ bankReviews: [{ ...statement, entryIds: [null] }] }),
    ).toMatchObject({
      status: "blocked",
      reason: expect.stringMatching(/mudaram/),
    });
    expect(
      proof({
        bankReviews: [
          {
            ...statement,
            entryIds: ["essential-expense", "essential-expense"],
          },
        ],
      }),
    ).toMatchObject({ status: "blocked" });
    expect(
      proof({ entries: [entry(), entry({ id: "new-entry" })] }),
    ).toMatchObject({
      status: "blocked",
      reason: expect.stringMatching(/mudaram/),
    });
  });

  it("ignores no mere card inventory and blocks only independently unproven real payments", () => {
    expect(proof().status).toBe("reviewable");
    expect(
      proof({
        entries: [
          entry(),
          entry({
            id: "unproven-card",
            channel: "CARD",
            account: "Cartão conhecido",
          }),
        ],
      }),
    ).toMatchObject({
      status: "blocked",
      reason: expect.stringMatching(/cartão/),
    });
    expect(
      proof({ entries: [entry({ cardSettlementStatus: "LINKED" })] }),
    ).toMatchObject({
      status: "blocked",
      reason: expect.stringMatching(/cartão/),
    });
    expect(
      proof({
        entries: [
          entry(),
          entry({ id: "manual", channel: "MANUAL", account: null }),
        ],
      }),
    ).toMatchObject({
      status: "blocked",
      reason: expect.stringMatching(/sem vínculo/),
    });
    expect(
      proof({
        entries: [
          entry(),
          entry({ id: "undated", channel: "MANUAL", paidOn: null }),
        ],
      }),
    ).toMatchObject({
      status: "blocked",
      reason: expect.stringMatching(/sem data/),
    });
    expect(
      proof({ entries: [entry({ reviewStatus: "REVERSAL_PENDING" })] }),
    ).toMatchObject({
      status: "blocked",
      reason: expect.stringMatching(/estornos pendentes/),
    });
  });

  it("subtracts only linked verified refunds and rejects missing or inconsistent counterparts", () => {
    const refund = entry({ id: "refund", kind: "INCOME", amount: "5.05" });
    const reversal = {
      kind: "REVERSAL",
      entryId: refund.id,
      relatedEntryId: "essential-expense",
    };
    expect(
      proof({
        entries: [entry(), refund],
        bankReviews: [
          { ...statement, entryIds: ["essential-expense", "refund"] },
        ],
        relations: [reversal],
      }),
    ).toMatchObject({ status: "reviewable", rows: [{ netPaidCents: "2995" }] });
    expect(proof({ relations: [reversal] })).toMatchObject({
      status: "blocked",
      reason: expect.stringMatching(/dois lançamentos/),
    });
    expect(
      proof({
        entries: [entry(), { ...refund, amount: "35.01" }],
        bankReviews: [
          { ...statement, entryIds: ["essential-expense", "refund"] },
        ],
        relations: [reversal],
      }),
    ).toMatchObject({
      status: "blocked",
      reason: expect.stringMatching(/não bate/),
    });
  });

  it("excludes a transfer only if both confirmed bank legs agree", () => {
    const outgoing = entry({ id: "outgoing", amount: "9.15" });
    const incoming = entry({
      id: "incoming",
      kind: "INCOME",
      amount: "9.15",
      account: "Outra conta",
    });
    const first = { ...statement, entryIds: ["essential-expense", "outgoing"] };
    const other = {
      ...statement,
      account: "Outra conta",
      statementId: "other",
      entryIds: ["incoming"],
    };
    const lines = proof({
      entries: [entry(), outgoing, incoming],
      requiredBankAccounts: ["Banco fictício", "Outra conta"],
      bankReviews: [first, other],
      relations: [
        { entryId: "outgoing", relatedEntryId: "incoming", kind: "TRANSFER" },
      ],
    });
    expect(lines).toMatchObject({
      status: "reviewable",
      rows: [{ entryId: "essential-expense", netPaidCents: "3500" }],
    });
  });
});

it("does not treat duplicate ledger IDs or blank realized amounts as complete evidence", () => {
  expect(proof({ entries: [entry(), entry()] })).toMatchObject({
    status: "blocked",
    reason: expect.stringMatching(/repetidos/),
  });
  expect(proof({ entries: [entry({ amount: null })] })).toMatchObject({
    status: "blocked",
    reason: expect.stringMatching(/sem valor confirmado/),
  });
  expect(proof({ entries: [entry({ amount: "0.00" })] })).toMatchObject({
    status: "blocked",
    reason: expect.stringMatching(/sem valor pago comprovado/),
  });
});

it("ignores relations without a current expense and refuses a missing leg", () => {
  expect(
    proof({
      relations: [
        {
          kind: "REVERSAL",
          entryId: "outside",
          relatedEntryId: "outside-as-well",
        },
      ],
    }),
  ).toMatchObject({ status: "reviewable" });
  expect(
    proof({
      relations: [
        {
          kind: "REVERSAL",
          entryId: "income-outside",
          relatedEntryId: "essential-expense",
        },
      ],
    }),
  ).toMatchObject({
    status: "blocked",
    reason: expect.stringMatching(/dois lançamentos/),
  });
});

it("refuses inconsistent or unsupported relations, not just unsupported payment channels", () => {
  const credit = entry({ id: "credit", kind: "INCOME", amount: "10.00" });
  const evidence = {
    entries: [entry(), credit],
    bankReviews: [{ ...statement, entryIds: ["essential-expense", "credit"] }],
  };
  expect(
    proof({
      ...evidence,
      relations: [
        {
          kind: "TRANSFER",
          entryId: "essential-expense",
          relatedEntryId: "credit",
        },
      ],
    }),
  ).toMatchObject({
    status: "blocked",
    reason: expect.stringMatching(/transferência com vínculo/),
  });
  expect(
    proof({
      ...evidence,
      relations: [
        {
          kind: "REVERSAL",
          entryId: "essential-expense",
          relatedEntryId: "credit",
        },
      ],
    }),
  ).toMatchObject({
    status: "blocked",
    reason: expect.stringMatching(/estorno com vínculo/),
  });
  expect(
    proof({
      ...evidence,
      relations: [
        {
          kind: "unverified-fixture",
          entryId: "essential-expense",
          relatedEntryId: "credit",
        },
      ],
    }),
  ).toMatchObject({
    status: "blocked",
    reason: expect.stringMatching(/relação entre lançamentos/),
  });
});

it("has nothing to classify after a fully corroborated refund", () => {
  const credit = entry({ id: "refund", kind: "INCOME", amount: "35.00" });
  expect(
    proof({
      entries: [entry(), credit],
      bankReviews: [
        { ...statement, entryIds: ["essential-expense", "refund"] },
      ],
      relations: [
        {
          kind: "REVERSAL",
          entryId: "refund",
          relatedEntryId: "essential-expense",
        },
      ],
    }),
  ).toMatchObject({
    status: "blocked",
    reason: expect.stringMatching(/Não há despesa paga/),
  });
});

it("rejects an expense-side relation without its paired ledger row", () => {
  expect(
    proof({
      relations: [
        {
          kind: "TRANSFER",
          entryId: "essential-expense",
          relatedEntryId: "unavailable",
        },
      ],
    }),
  ).toMatchObject({
    status: "blocked",
    reason: expect.stringMatching(/dois lançamentos/),
  });
});

it("orders verified rows by paid date and then by ID", () => {
  const entries = [
    entry({ id: "b", paidOn: "2026-11-11" }),
    entry({ id: "a", paidOn: "2026-11-11" }),
    entry({ id: "z", paidOn: "2026-11-01" }),
  ];
  const result = proof({
    entries,
    bankReviews: [{ ...statement, entryIds: entries.map(({ id }) => id) }],
  });
  if (result.status !== "reviewable") throw Error(result.reason);
  expect(result.rows.map(({ entryId }) => entryId)).toEqual(["z", "a", "b"]);
});
