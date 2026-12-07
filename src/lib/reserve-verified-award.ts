import type { ReserveRecognition } from "@/lib/achievement-recognition";

type Balance = { id: string; observedOn: string; amountCents: bigint };

export function lastThreeClosedMonths(today: string) {
  const pivot = new Date(today.slice(0, 7) + "-01T00:00:00Z");
  return [3, 2, 1].map((offset) => {
    const date = new Date(pivot);
    date.setUTCMonth(date.getUTCMonth() - offset);
    return date.toISOString().slice(0, 7);
  });
}

const saoPauloDate = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Sao_Paulo",
});

export function canUseHistoricalReserveSettings(
  current: Pick<Balance, "observedOn"> & { recordedAt: Date },
  settingsUpdatedAt?: Date,
) {
  // This repository has no settings deletion or version history. A row
  // written later can neither prove its old value nor prove there was no goal.
  return (
    !settingsUpdatedAt ||
    (settingsUpdatedAt < current.recordedAt &&
      saoPauloDate.format(settingsUpdatedAt) <= current.observedOn)
  );
}

export function canRecognizeFirstVerifiedReserve(input: {
  current: Balance & { recordedAt: Date };
  settingsUpdatedAt?: Date;
  priorToSettings?: Balance;
  thresholdCents: bigint;
}) {
  const { current, settingsUpdatedAt, priorToSettings, thresholdCents } = input;
  if (!settingsUpdatedAt) return true;
  if (settingsUpdatedAt >= current.recordedAt) return false;
  if (!priorToSettings) return true;

  // A balance re-saved after a goal edit cannot double as a new achievement.
  return (
    priorToSettings.observedOn < current.observedOn &&
    priorToSettings.amountCents < thresholdCents &&
    priorToSettings.amountCents < current.amountCents
  );
}

export function decideReserveVerifiedAward(input: {
  thresholdCents: bigint;
  proofDigest: string;
  current: Balance;
  prior: { balance: Balance | null; proofDigest: string } | null;
  firstVerificationSafe: boolean;
}): ReserveRecognition | null {
  const { current, thresholdCents, prior, proofDigest } = input;
  if (current.amountCents < thresholdCents) return null;
  if (!prior) return input.firstVerificationSafe ? "first-verified" : null;

  const previous = prior.balance;
  if (
    !previous ||
    prior.proofDigest !== proofDigest ||
    previous.id === current.id ||
    previous.observedOn >= current.observedOn ||
    previous.amountCents >= thresholdCents
  )
    return null;

  // Previous < threshold <= current also proves a strict increase.
  return "crossing";
}

export function reserveProgressPercentage(
  balanceCents: bigint,
  thresholdCents: bigint,
) {
  if (balanceCents <= 0n) return 0;
  if (balanceCents >= thresholdCents) return 100;
  // Round down once to whole points, without converting raw cents to Number.
  return Number((balanceCents * 100n) / thresholdCents);
}
