import { expect, it } from "vitest";
import { latestRecordedEntryDate } from "@/lib/financial-close-evidence";

it("separates actual records in the selected month from plans and invalid dates", () => {
  const records = [
    { actualDate: "2026-12-01", actualAmount: "0" },
    { actualDate: "2026-12-09", actualAmount: "159" },
    { actualDate: "2026-12-03", actualAmount: "100" },
    { actualDate: "2026-12-25", actualAmount: null },
    { actualDate: "2027-01-02", actualAmount: "44" },
    { actualDate: null, actualAmount: "50" },
    { actualDate: "2026-12-invalid", actualAmount: "185" },
  ];
  expect(latestRecordedEntryDate("2026-12", records)).toBe("2026-12-09");
  expect(latestRecordedEntryDate("2026-11", records)).toBeNull();
});
