export type StatementImportReceipt = {
  importedCount: number;
  alreadyImportedCount: number;
  duplicateCount: number;
  pendingReviewCount: number;
  entriesByMonth: Record<string, string[]>;
};

export type StatementImportReview = {
  month: string;
  entriesByMonth: StatementImportReceipt["entriesByMonth"];
};
