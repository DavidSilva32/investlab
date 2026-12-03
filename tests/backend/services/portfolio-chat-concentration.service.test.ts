import { beforeEach, describe, expect, it, vi } from "vitest";

const { getAllocation } = vi.hoisted(() => ({ getAllocation: vi.fn() }));
vi.mock("@/backend/services/portfolio-allocation.service", () => ({
  portfolioAllocationService: { getAllocation },
}));

import { portfolioChatConcentrationService as service } from "@/backend/services/portfolio-chat-concentration.service";
import {
  getDataOwnerId,
  runWithDataOwner,
} from "@/infrastructure/auth/data-owner-context";

function position(
  id: string,
  cents: string | null,
  classification: {
    assetClass: string | null;
    subClass: string | null;
    geography: string | null;
  },
  referenceDate: string | null = "2026-12-01",
) {
  return {
    id,
    product: id,
    assetCode: id,
    totalValue: "999999.00",
    canonicalValueCents: cents,
    classification,
    referenceDate,
  };
}
const equities = {
  assetClass: "Renda variável",
  subClass: "Ações",
  geography: "Brasil",
};
const fixed = {
  assetClass: "Renda fixa",
  subClass: "CDB",
  geography: "Brasil",
};
const unknown = { assetClass: null, subClass: null, geography: null };

describe("PortfolioChatConcentrationService", () => {
  beforeEach(() => {
    getAllocation.mockReset();
  });

  it("uses only the connected owner, groups canonical values and states unknown coverage", async () => {
    getAllocation.mockImplementation(async (requestId: string) => {
      expect(requestId).toBe("req");
      expect(getDataOwnerId()).toBe("owner");
      return [
        position("AAA3", "5500", equities),
        position("BBB4", "2500", equities, null),
        {
          ...position("CDB", "1000", fixed),
          conversionDate: "2026-11-30",
          canonicalValueSource: "CDB_ESTIMATE",
        },
        position("unknown", "1000", unknown),
        position("without-fx", null, unknown),
      ];
    });
    const { message } = await runWithDataOwner("owner", () =>
      service.answer({ dimension: "class", limit: 1 }, "req"),
    );
    expect(message).toContain("Renda variável");
    expect(message).toMatch(/80% do valor conhecido/);
    expect(message).toMatch(/100,00/);
    expect(message).toContain("4 de 5 posições");
    expect(message).toContain("Mostrando 1 de 3 grupos");
    expect(message).toContain("fora do cálculo: 1");
    expect(message).toContain("sem identificação de classe: 1");
    expect(message).toContain("30/11/2026 a 01/12/2026");
    expect(message).toContain(
      "valor estimado pelo CDI incluídas no cálculo: 1",
    );
    expect(message).toContain("sem data de referência: 1");
    expect(message).not.toContain("999.999");
    expect(message).not.toContain("without-fx");
  });

  it.each([
    ["asset", "AAA3"],
    ["subclass", "Ações"],
    ["geography", "Brasil"],
  ] as const)(
    "maps the %s dimension to the canonical grouping",
    async (dimension, label) => {
      getAllocation.mockResolvedValue([position("AAA3", "5500", equities)]);
      const { message } = await runWithDataOwner("owner", () =>
        service.answer({ dimension }, "req"),
      );
      expect(message).toContain(label);
      expect(message).toContain("100% do valor conhecido");
    },
  );

  it("distinguishes no positions from positions without any confirmed value", async () => {
    getAllocation
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([position("missing", null, unknown)]);
    const empty = await runWithDataOwner("owner", () =>
      service.answer({ dimension: "asset" }, "req"),
    );
    const unavailable = await runWithDataOwner("owner", () =>
      service.answer({ dimension: "asset" }, "req"),
    );
    expect(empty.message).toContain("Não encontrei posições");
    expect(unavailable.message).toContain(
      "nenhuma tem valor conhecido em reais",
    );
    expect(unavailable.message).not.toContain("0,00");
  });

  it("does not produce misleading percentages for zero or mixed signed exposures", async () => {
    getAllocation.mockResolvedValueOnce([position("AAA3", "0", equities)]);
    getAllocation.mockResolvedValueOnce([
      position("AAA3", "1000", equities),
      position("CDB", "-200", fixed),
    ]);
    const zero = await runWithDataOwner("owner", () =>
      service.answer({ dimension: "asset" }, "req"),
    );
    const mixed = await runWithDataOwner("owner", () =>
      service.answer({ dimension: "asset" }, "req"),
    );
    expect(zero.message).toContain("total conhecido não é positivo");
    expect(mixed.message).toContain("valores negativos");
    expect(mixed.message).not.toContain("%");
  });

  it("uses estimate dates when available and recognizes a fallback value without any known date", async () => {
    getAllocation
      .mockResolvedValueOnce([
        {
          ...position("CDB-CENTS", "1200", fixed, null),
          estimatedValueCents: "1200",
          estimatedThrough: "2026-12-02",
          canonicalValueSource: "CDB_ESTIMATE",
        },
        {
          ...position("CDB-DECIMAL", "800", fixed),
          estimatedValue: "8.00",
          canonicalValueSource: "CDB_ESTIMATE",
        },
      ])
      .mockResolvedValueOnce([
        {
          ...position("legacy", null, equities, null),
          canonicalValueCents: undefined,
          totalValue: "23.00",
        },
      ]);

    const estimated = await runWithDataOwner("owner", () =>
      service.answer({ dimension: "asset" }, "req"),
    );
    const fallback = await runWithDataOwner("owner", () =>
      service.answer({ dimension: "asset" }, "req"),
    );

    expect(estimated.message).toContain("01/12/2026 a 02/12/2026");
    expect(estimated.message).toContain(
      "valor estimado pelo CDI incluídas no cálculo: 2",
    );
    expect(estimated.message).not.toContain("sem data de referência");
    expect(fallback.message).toContain("23,00");
    expect(fallback.message).toContain("100% do valor conhecido");
    expect(fallback.message).toContain(
      "Posições valoradas sem data de referência: 1",
    );
    expect(fallback.message).not.toContain("Data de referência conhecida");
    expect(fallback.message).not.toContain(
      "As referências de valor e câmbio variam",
    );
  });

  it("bounds the response and rejects unauthenticated requests before reading", async () => {
    await expect(service.answer({ dimension: "asset" }, "req")).rejects.toThrow(
      "Não autenticado",
    );
    await expect(
      runWithDataOwner("owner", () =>
        service.answer({ dimension: "asset", limit: 11 }, "req"),
      ),
    ).rejects.toThrow("entre 1 e 10");
    expect(getAllocation).not.toHaveBeenCalled();
  });
});
