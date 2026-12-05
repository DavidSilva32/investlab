type RecordedEntry = { actualDate: string | null; actualAmount: string | null };

export function latestRecordedEntryDate(
  month: string,
  entries: RecordedEntry[],
) {
  return entries.reduce<string | null>(
    (latest, { actualDate, actualAmount }) => {
      if (
        actualAmount === null ||
        !actualDate ||
        !/^\d{4}-\d{2}-\d{2}$/.test(actualDate) ||
        !actualDate.startsWith(`${month}-`)
      ) {
        return latest;
      }
      return latest === null || actualDate > latest ? actualDate : latest;
    },
    null,
  );
}
