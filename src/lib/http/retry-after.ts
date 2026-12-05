/** Treat Retry-After as either delta-seconds or an HTTP date. */
export function retryAfterSeconds(value: string | null, nowMs = Date.now()) {
  const text = value?.trim();
  if (!text) return null;
  if (/^\d+$/.test(text)) {
    const seconds = Number(text);
    return Number.isSafeInteger(seconds) ? seconds : null;
  }
  const time = Date.parse(text);
  if (!Number.isFinite(time)) return null;
  return Math.max(0, Math.ceil((time - nowMs) / 1000));
}

export function upstreamRetryDate(
  seconds: number | undefined,
  nowMs = Date.now(),
) {
  const wait =
    seconds !== undefined && Number.isSafeInteger(seconds) && seconds >= 0
      ? seconds
      : 60;
  const timestamp = nowMs + wait * 1000;
  return Number.isSafeInteger(timestamp) && Math.abs(timestamp) <= 8.64e15
    ? new Date(timestamp)
    : new Date(nowMs + 60_000);
}
