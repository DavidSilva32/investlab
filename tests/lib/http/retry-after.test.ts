import { expect, it } from "vitest";
import { retryAfterSeconds, upstreamRetryDate } from "@/lib/http/retry-after";

it("reads valid Retry-After and ignores malformed values", () => {
  const now = Date.parse("2026-12-05T04:00:00Z");
  expect(retryAfterSeconds(null, now)).toBeNull();
  expect(retryAfterSeconds(" ", now)).toBeNull();
  expect(retryAfterSeconds("20", now)).toBe(20);
  expect(retryAfterSeconds("999999999999999999999", now)).toBeNull();
  expect(retryAfterSeconds("Sat, 05 Dec 2026 04:03:00 GMT", now)).toBe(180);
  expect(retryAfterSeconds("Fri, 04 Dec 2026 04:03:00 GMT", now)).toBe(0);
  expect(retryAfterSeconds("later", now)).toBeNull();
});
it("persists the provider deadline and uses a safe default if none is valid", () => {
  const now = Date.parse("2026-12-05T04:00:00Z");
  expect(upstreamRetryDate(0, now).getTime()).toBe(now);
  expect(upstreamRetryDate(90, now).getTime()).toBe(now + 90000);
  for (const seconds of [undefined, NaN, -1, Number.MAX_SAFE_INTEGER]) {
    expect(upstreamRetryDate(seconds, now).getTime()).toBe(now + 60000);
  }
});
