import { describe, expect, it } from "vitest";
import { statementConfirmSchema } from "@/backend/schemas/financial-statement-import.schema";

const validInput = {
  fileHash: "a".repeat(64),
  rows: [
    {
      sourceRow: 2,
      kind: "EXPENSE",
      description: " Mercado ",
      categoryId: "123e4567-e89b-42d3-a456-426614174000",
      actualDate: "2026-11-14",
      actualAmount: 12.5,
    },
  ],
};

describe("statementConfirmSchema", () => {
  it("applies default options and trims valid row descriptions", () => {
    expect(statementConfirmSchema.parse(validInput)).toMatchObject({
      rememberCategories: true,
      rows: [{ description: "Mercado" }],
    });
  });

  it.each([
    [{ start: "2026-11-01", end: "2026-11-30" }, true],
    [{ start: "2026-11-30", end: "2026-11-01" }, false],
    [{ start: "2026-11-01" }, false],
    [null, true],
  ])(
    "validates optional file-declared boundaries (%j)",
    (declaredPeriod, valid) => {
      expect(
        statementConfirmSchema.safeParse({ ...validInput, declaredPeriod })
          .success,
      ).toBe(valid);
    },
  );

  it("accepts the category-memory option and nullable categories for duplicate rows", () => {
    expect(
      statementConfirmSchema.parse({
        ...validInput,
        rememberCategories: false,
        rows: [
          {
            ...validInput.rows[0],
            categoryId: null,
            actualDate: "2024-02-29",
          },
        ],
      }),
    ).toMatchObject({
      rememberCategories: false,
      rows: [{ categoryId: null }],
    });
  });

  it.each(["2026-02-29", "2026-13-01", "14/11/2026", "2026-2-01"])(
    "rejects invalid calendar date %s",
    (actualDate) => {
      expect(
        statementConfirmSchema.safeParse({
          ...validInput,
          rows: [{ ...validInput.rows[0], actualDate }],
        }).success,
      ).toBe(false);
    },
  );

  it("rejects repeated source rows", () => {
    const result = statementConfirmSchema.safeParse({
      ...validInput,
      rows: [validInput.rows[0], { ...validInput.rows[0] }],
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues).toContainEqual(
        expect.objectContaining({
          code: "custom",
          message: "Há linhas repetidas na confirmação.",
        }),
      );
    }
  });

  it("does not accept duplicate decisions from the client preview", () => {
    expect(
      statementConfirmSchema.safeParse({
        ...validInput,
        rows: [
          {
            ...validInput.rows[0],
            possibleDuplicate: false,
            possibleDuplicateAccountAliases: [],
          },
        ],
      }).success,
    ).toBe(false);
  });

  it("rejects reusing one manual entry as the duplicate match for two rows", () => {
    const result = statementConfirmSchema.safeParse({
      ...validInput,
      rows: [2, 3].map((sourceRow) => ({
        ...validInput.rows[0],
        sourceRow,
        manualDuplicateEntryId: "223e4567-e89b-42d3-a456-426614174000",
      })),
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues).toContainEqual(
        expect.objectContaining({
          code: "custom",
          message:
            "Cada lançamento manual só pode corresponder a uma linha do extrato.",
        }),
      );
    }
  });

  it("rejects reusing one account entry as the duplicate match for two rows", () => {
    const result = statementConfirmSchema.safeParse({
      ...validInput,
      accountAlias: "Inter",
      rows: [2, 3].map((sourceRow) => ({
        ...validInput.rows[0],
        sourceRow,
        categoryId: null,
        accountDuplicateEntryId: "223e4567-e89b-42d3-a456-426614174000",
      })),
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues).toContainEqual(
        expect.objectContaining({
          code: "custom",
          message:
            "Cada movimentação existente só pode corresponder a uma linha do extrato.",
        }),
      );
    }
  });

  it.each([
    { coverageStart: "2026-11-01", coverageEnd: null },
    { coverageStart: "2026-11-20", coverageEnd: "2026-11-01" },
  ])(
    "rejects an incomplete or reversed observed coverage range",
    (coverage) => {
      const result = statementConfirmSchema.safeParse({
        ...validInput,
        ...coverage,
      });
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error.issues).toContainEqual(
          expect.objectContaining({
            code: "custom",
            message: "Confira o período coberto pelo extrato.",
          }),
        );
      }
    },
  );

  it.each([
    { fileHash: "bad" },
    { rows: [] },
    { rows: Array.from({ length: 501 }, () => validInput.rows[0]) },
    { rows: [{ ...validInput.rows[0], sourceRow: 1 }] },
    { rows: [{ ...validInput.rows[0], sourceRow: 100_001 }] },
    { rows: [{ ...validInput.rows[0], kind: "TRANSFER" }] },
    { rows: [{ ...validInput.rows[0], description: "   " }] },
    { rows: [{ ...validInput.rows[0], categoryId: "not-a-uuid" }] },
    { rows: [{ ...validInput.rows[0], actualAmount: Number.NaN }] },
    { rows: [{ ...validInput.rows[0], actualAmount: Infinity }] },
    { rows: [{ ...validInput.rows[0], actualAmount: 0 }] },
    { rows: [{ ...validInput.rows[0], actualAmount: 1_000_000_000_000 }] },
    { unexpected: true },
  ])("rejects invalid confirmation data %#", (override) => {
    expect(
      statementConfirmSchema.safeParse({ ...validInput, ...override }).success,
    ).toBe(false);
  });
});
