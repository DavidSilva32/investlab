import { describe, expect, it } from "vitest";
import {
  classifyActionableBetaDeadline,
  classifyBetaDeadline,
  parseAdminAttentionFilter,
} from "@/lib/admin-access-attention";

describe("classifyBetaDeadline", () => {
  const asOf = Date.parse("2026-01-01T12:00:00Z");
  it.each([
    [null, null],
    ["invalid", null],
    [new Date("2026-01-01T12:00:00Z"), "beta-vencido"],
    ["2026-01-08T12:00:00Z", "beta-a-vencer"],
    ["2026-01-08T12:00:00.001Z", null],
  ])("classifies %s with the server timestamp", (value, expected) => {
    expect(classifyBetaDeadline(value, asOf)).toBe(expected);
  });
});

describe("classifyActionableBetaDeadline", () => {
  const asOf = Date.parse("2026-01-01T12:00:00Z");

  it.each([
    ["USER", "ACTIVE", "2026-01-01T12:00:00Z", "beta-vencido"],
    ["USER", "ACTIVE", "2026-01-08T12:00:00Z", "beta-a-vencer"],
    ["USER", "ACTIVE", null, null],
    ["USER", "DISABLED", "2026-01-01T12:00:00Z", null],
    ["USER", "PENDING", "2026-01-08T12:00:00Z", null],
    ["ADMIN", "ACTIVE", "2026-01-01T12:00:00Z", null],
  ] as const)(
    "classifies %s / %s with expiry %s",
    (role, accountStatus, betaExpiresAt, expected) => {
      expect(
        classifyActionableBetaDeadline(
          { role, accountStatus, betaExpiresAt },
          asOf,
        ),
      ).toBe(expected);
    },
  );
});

describe("parseAdminAttentionFilter", () => {
  it.each([
    ["beta-vencido", "beta-vencido"],
    ["beta-a-vencer", "beta-a-vencer"],
    ["convites-pendentes", "convites-pendentes"],
    ["indefinido", null],
    [undefined, null],
    [["beta-vencido", "beta-a-vencer"], null],
  ])("recognizes allowed query state %s", (value, expected) => {
    expect(parseAdminAttentionFilter(value)).toBe(expected);
  });
});
