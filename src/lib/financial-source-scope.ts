export type ScopeSource = {
  kind: "ACCOUNT" | "CARD";
  label: string | null;
  status:
    | "review-recorded"
    | "statement-needs-review"
    | "statement-missing"
    | "card-proof-unavailable"
    | "unidentified";
};
export const outsideSourceChoices = ["reported", "none-known"] as const;
export type OutsideSources = (typeof outsideSourceChoices)[number];
export type FinancialSourceScope = {
  month: string;
  sources: ScopeSource[];
  revision: string;
  declaration:
    | { state: "absent" | "stale" }
    | { state: "saved"; outsideSources: OutsideSources };
};
export const sourceScopeKey = (owner: string, month: string) =>
  ["finances", "source-scope", owner, month] as const;
