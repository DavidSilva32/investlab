import { describe, expect, it } from "vitest";

import {
  exceedsMeetingSummaryLimit,
  MEETING_SUMMARY_MAX_LENGTH,
} from "@/lib/planner-meeting-summary-limit";

describe("limite do resumo de reunião", () => {
  it("aceita o limite exato e ignora espaços nas pontas", () => {
    const summary = "a".repeat(MEETING_SUMMARY_MAX_LENGTH);
    expect(exceedsMeetingSummaryLimit(summary)).toBe(false);
    expect(exceedsMeetingSummaryLimit(` \n${summary}\t `)).toBe(false);
  });

  it("detecta o primeiro caractere excedente sem mudar o texto", () => {
    const summary = "a".repeat(MEETING_SUMMARY_MAX_LENGTH + 1);
    expect(exceedsMeetingSummaryLimit(summary)).toBe(true);
    expect(summary.length).toBe(10_001);
  });
  it("conta pontos de código Unicode como a validação da API", () => {
    const emoji = "😀";
    const summary = emoji.repeat(MEETING_SUMMARY_MAX_LENGTH);
    expect(exceedsMeetingSummaryLimit(summary)).toBe(false);
    expect(exceedsMeetingSummaryLimit(summary + emoji)).toBe(true);
  });
});
