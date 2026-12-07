import { expect, it } from "vitest";
import {
  canRecognizeFirstVerifiedReserve,
  decideReserveVerifiedAward,
  lastThreeClosedMonths,
  reserveProgressPercentage,
} from "@/lib/reserve-verified-award";

const current = {
  id: "ref-current",
  observedOn: "2026-12-12",
  amountCents: 30_000n,
  recordedAt: new Date("2026-12-12T12:00:00Z"),
};
const earlier = {
  id: "ref-earlier",
  observedOn: "2026-12-09",
  amountCents: 29_999n,
};
const prior = { balance: earlier, proofDigest: "same" };
const base = {
  thresholdCents: 30_000n,
  proofDigest: "same",
  current,
  prior,
  firstVerificationSafe: true,
};

it("uses the immediately preceding three closed months, including a year boundary", () => {
  expect(lastThreeClosedMonths("2026-01-31")).toEqual([
    "2025-10",
    "2025-11",
    "2025-12",
  ]);
  expect(lastThreeClosedMonths("2026-12-01")).toEqual([
    "2026-09",
    "2026-10",
    "2026-11",
  ]);
});

it("recognizes a valid first verification without requiring a new deposit", () => {
  expect(decideReserveVerifiedAward({ ...base, prior: null })).toBe(
    "first-verified",
  );
  expect(
    decideReserveVerifiedAward({
      ...base,
      prior: null,
      firstVerificationSafe: false,
    }),
  ).toBeNull();
});

it("requires a real new-date crossing under identical proof and threshold", () => {
  expect(decideReserveVerifiedAward(base)).toBe("crossing");
  expect(
    decideReserveVerifiedAward({ ...base, thresholdCents: 30_001n }),
  ).toBeNull();
  expect(
    decideReserveVerifiedAward({
      ...base,
      prior: { ...prior, proofDigest: "changed" },
    }),
  ).toBeNull();
  expect(
    decideReserveVerifiedAward({ ...base, prior: { ...prior, balance: null } }),
  ).toBeNull();
  expect(
    decideReserveVerifiedAward({
      ...base,
      current: { ...current, id: earlier.id },
    }),
  ).toBeNull();
  expect(
    decideReserveVerifiedAward({
      ...base,
      current: { ...current, observedOn: earlier.observedOn },
    }),
  ).toBeNull();
  expect(
    decideReserveVerifiedAward({
      ...base,
      prior: { ...prior, balance: { ...earlier, amountCents: 30_000n } },
    }),
  ).toBeNull();
});

it("does not let a goal edit make an old or repeatedly entered balance look like first verification", () => {
  const first = { current, thresholdCents: 30_000n };
  const settingsUpdatedAt = new Date("2026-12-10T00:00:00Z");
  expect(canRecognizeFirstVerifiedReserve(first)).toBe(true);
  expect(
    canRecognizeFirstVerifiedReserve({
      ...first,
      settingsUpdatedAt: current.recordedAt,
    }),
  ).toBe(false);
  expect(
    canRecognizeFirstVerifiedReserve({ ...first, settingsUpdatedAt }),
  ).toBe(true);
  expect(
    canRecognizeFirstVerifiedReserve({
      ...first,
      settingsUpdatedAt,
      priorToSettings: earlier,
    }),
  ).toBe(true);
  expect(
    canRecognizeFirstVerifiedReserve({
      ...first,
      settingsUpdatedAt,
      priorToSettings: { ...earlier, amountCents: current.amountCents },
    }),
  ).toBe(false);
  expect(
    canRecognizeFirstVerifiedReserve({
      ...first,
      settingsUpdatedAt,
      priorToSettings: { ...earlier, observedOn: current.observedOn },
    }),
  ).toBe(false);
  expect(
    canRecognizeFirstVerifiedReserve({
      ...first,
      settingsUpdatedAt,
      priorToSettings: earlier,
      thresholdCents: 25_000n,
    }),
  ).toBe(false);
});

it("calculates bounded whole reserve progress without floating-point rounding on cents", () => {
  expect(reserveProgressPercentage(0n, 300n)).toBe(0);
  expect(reserveProgressPercentage(-1n, 300n)).toBe(0);
  expect(reserveProgressPercentage(100n, 300n)).toBe(33);
  expect(reserveProgressPercentage(299n, 300n)).toBe(99);
  expect(reserveProgressPercentage(301n, 300n)).toBe(100);
  expect(
    reserveProgressPercentage(999999999999999999n, 1000000000000000000n),
  ).toBe(99);
});
