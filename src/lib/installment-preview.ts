const validDate = /^(19\d{2}|20\d{2})-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const validAmount = /^\d{1,12}(?:[,.]\d{1,2})?$/;
const dateOf = (year: number, month: number, day: number) =>
  new Date(Date.UTC(year, month - 1, day));
const daysInMonth = (year: number, month: number) =>
  dateOf(year, month + 1, 0).getUTCDate();

export function installmentPreview(
  amount: string,
  count: string,
  date: string,
) {
  const rawAmount = amount.trim();
  if (!validAmount.test(rawAmount)) return { error: "amount" } as const;

  const [reais, fraction = ""] = rawAmount.split(/[,.]/);
  const total = BigInt(reais) * 100n + BigInt(fraction.padEnd(2, "0"));
  if (total === 0n) return { error: "amount" } as const;
  if (!/^\d{1,2}$/.test(count)) return { error: "count" } as const;
  const quantity = Number(count);
  if (quantity < 2 || quantity > 60) return { error: "count" } as const;
  if (total < BigInt(quantity)) return { error: "tooSmall" } as const;
  if (!validDate.test(date)) return { error: "date" } as const;

  const [year, month, day] = date.split("-").map(Number);
  if (day > daysInMonth(year, month)) return { error: "date" } as const;
  const quot = total / BigInt(quantity);
  const remainder = total % BigInt(quantity);

  return {
    totalCents: total.toString(),
    rows: Array.from({ length: quantity }, (_, index) => {
      const next = dateOf(year, month + index, 1);
      const nextYear = next.getUTCFullYear();
      const nextMonth = next.getUTCMonth() + 1;
      return {
        date: dateOf(
          nextYear,
          nextMonth,
          Math.min(day, daysInMonth(nextYear, nextMonth)),
        )
          .toISOString()
          .slice(0, 10),
        cents: (quot + (BigInt(index) < remainder ? 1n : 0n)).toString(),
      };
    }),
  };
}
