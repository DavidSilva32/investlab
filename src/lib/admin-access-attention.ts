export const adminAttentionFilters = [
  "convites-pendentes",
  "beta-a-vencer",
  "beta-vencido",
] as const;

export type AdminAttentionFilter = (typeof adminAttentionFilters)[number];

export function parseAdminAttentionFilter(
  value: string | string[] | undefined,
): AdminAttentionFilter | null {
  return adminAttentionFilters.find((filter) => filter === value) ?? null;
}

export function classifyBetaDeadline(
  value: string | Date | null,
  asOf: number,
): "beta-a-vencer" | "beta-vencido" | null {
  if (!value) return null;
  const expires =
    typeof value === "string" ? Date.parse(value) : value.getTime();
  if (expires <= asOf) return "beta-vencido";
  return expires <= asOf + 7 * 24 * 60 * 60 * 1000 ? "beta-a-vencer" : null;
}

type BetaAccessAccount = {
  role: string;
  accountStatus: string;
};

export function canExtendBetaAccess(account: BetaAccessAccount): boolean {
  return account.role === "USER" && account.accountStatus === "ACTIVE";
}

export function classifyActionableBetaDeadline(
  account: BetaAccessAccount & { betaExpiresAt: string | Date | null },
  asOf: number,
): "beta-a-vencer" | "beta-vencido" | null {
  return canExtendBetaAccess(account)
    ? classifyBetaDeadline(account.betaExpiresAt, asOf)
    : null;
}
