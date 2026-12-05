export const adminAuditActions = [
  "SUPPORT_STARTED",
  "SUPPORT_ENDED",
  "ACCOUNT_UPDATED",
  "ACCOUNT_REMOVED",
] as const;

export const adminAuditResults = ["APPLIED", "DENIED"] as const;

export const adminSupportReasons = [
  "HELP_REQUEST",
  "INVESTIGATE_ISSUE",
  "CHECK_ACCESS",
] as const;

export const adminAuditRetentionDays = 90;
export const adminAuditPageSize = 50;

export type AdminAuditAction = (typeof adminAuditActions)[number];
export type AdminAuditResult = (typeof adminAuditResults)[number];
export type AdminSupportReason = (typeof adminSupportReasons)[number];

export function adminAuditRetentionStart(now = new Date()) {
  return new Date(
    now.getTime() - adminAuditRetentionDays * 24 * 60 * 60 * 1000,
  );
}

export const adminAuditActionLabels: Record<AdminAuditAction, string> = {
  SUPPORT_STARTED: "Iniciou visualização de suporte",
  SUPPORT_ENDED: "Encerrou visualização de suporte",
  ACCOUNT_UPDATED: "Alterou conta ou permissões",
  ACCOUNT_REMOVED: "Removeu conta",
};

export const adminAuditResultLabels: Record<AdminAuditResult, string> = {
  APPLIED: "Concluída",
  DENIED: "Não realizada",
};

export const adminSupportReasonLabels: Record<AdminSupportReason, string> = {
  HELP_REQUEST: "Pedido de ajuda",
  INVESTIGATE_ISSUE: "Investigar problema",
  CHECK_ACCESS: "Conferir acesso",
};
