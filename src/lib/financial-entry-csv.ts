import { decimalToCents } from "@/lib/portfolio-money";

type FinancialEntryExportRow = {
  kind: "INCOME" | "EXPENSE";
  description: string;
  categoryName: string;
  expectedAmount: string | null;
  expectedDate: string | null;
  actualAmount: string | null;
  actualDate: string | null;
};

const safeMonth = /^(?:19|20)\d{2}-(?:0[1-9]|1[0-2])$/;
const isoDay = /^\d{4}-\d{2}-(?:0[1-9]|[12]\d|3[01])$/;
const riskyTextStart = /^[\p{Zs}\p{Cf}]*[\p{Cc}=+\-@＝＋－＠]/u;

function tableText(value: string) {
  const literal = riskyTextStart.test(value) ? "'" + value : value;
  return '"' + literal.replace(/"/g, '""') + '"';
}

function moneyCell(
  amount: string | null,
  kind: FinancialEntryExportRow["kind"],
) {
  const cents = decimalToCents(amount);
  if (cents === null) return "";
  const sign = cents < 0n || (cents > 0n && kind === "EXPENSE") ? "-" : "";
  const magnitude = cents < 0n ? -cents : cents;
  return (
    sign + magnitude / 100n + "," + String(magnitude % 100n).padStart(2, "0")
  );
}

function dateInMonth(date: string | null, month: string): date is string {
  return date !== null && isoDay.test(date) && date.slice(0, 7) === month;
}

export function financialEntryCsv(
  month: string,
  entries: FinancialEntryExportRow[],
) {
  if (!safeMonth.test(month)) return null;

  const rows: string[] = [];
  for (const entry of entries) {
    const actual = dateInMonth(entry.actualDate, month)
      ? entry.actualDate
      : null;
    const expected = dateInMonth(entry.expectedDate, month)
      ? entry.expectedDate
      : null;
    const date = actual ?? expected;
    if (!date) continue;
    const [year, monthNumber, day] = date.split("-");
    rows.push(
      [
        day + "/" + monthNumber + "/" + year,
        tableText(entry.description),
        tableText(entry.categoryName),
        moneyCell(
          actual ? entry.actualAmount : entry.expectedAmount,
          entry.kind,
        ),
        actual ? "Realizado" : "Previsto",
      ].join(";"),
    );
  }
  if (rows.length === 0) return null;
  return (
    "\uFEFFData;Descrição;Categoria;Valor;Situação\r\n" +
    rows.join("\r\n") +
    "\r\n"
  );
}

export function downloadFinancialEntryCsv(month: string, csv: string) {
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `lancamentos-${month}.csv`;
  document.body.append(link);
  try {
    link.click();
  } finally {
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
  }
}
