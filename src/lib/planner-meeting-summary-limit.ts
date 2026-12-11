export const MEETING_SUMMARY_MAX_LENGTH = 10_000;

export function exceedsMeetingSummaryLimit(summary: string) {
  return summary.trim().length > MEETING_SUMMARY_MAX_LENGTH;
}
