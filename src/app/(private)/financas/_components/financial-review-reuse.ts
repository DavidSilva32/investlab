import {
  lastDayOfReviewMonth,
  validFinanceReviewMonth,
} from "@/lib/finance-month-review";
import type { StatementImportReceipt } from "@/lib/financial-statement-import-receipt";

export type ImportedReviewStatement = {
  account: string;
  month: string;
  file: File;
  expiresAt: number;
};

export function eligibleReviewFile(file: File) {
  return (
    /\.(csv|xls|xlsx)$/i.test(file.name) &&
    file.size > 0 &&
    file.size <= 4 * 1024 * 1024
  );
}

export function getImportedReviewStatement({
  account,
  file,
  period,
  receipt,
}: {
  account: string;
  file: File | null;
  period: { start: string; end: string } | null | undefined;
  receipt: StatementImportReceipt;
}): ImportedReviewStatement | undefined {
  const trimmed = account.trim();
  if (!trimmed || !file || !eligibleReviewFile(file) || !period) return;
  const month = period.start.slice(0, 7);
  if (
    !validFinanceReviewMonth(month) ||
    period.start !== month + "-01" ||
    period.end !== lastDayOfReviewMonth(month) ||
    !receipt.entriesByMonth[month]?.length
  )
    return;
  return {
    account: trimmed,
    month,
    file,
    expiresAt: Date.now() + 5 * 60 * 1000,
  };
}
