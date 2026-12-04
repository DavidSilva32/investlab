export type FinancialBill = {
  id: string;
  source: "entry" | "recurrence";
  description: string;
  dueDate: string;
  amount: string | null;
};

export type FinancialBills = {
  overdue: FinancialBill[];
  upcoming: FinancialBill[];
  overdueSince: string;
  through: string;
};

export function financialBillHref(bill: FinancialBill) {
  const month = bill.dueDate.slice(0, 7);
  const id = encodeURIComponent(bill.id);
  return bill.source === "entry"
    ? `/financas?mes=${month}&lancamento=${id}`
    : `/financas?mes=${month}&gerenciar=recorrencias&recorrencia=${id}`;
}
