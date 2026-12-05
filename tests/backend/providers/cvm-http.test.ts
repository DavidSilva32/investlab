import { expect, it } from "vitest";
import { checkCvmResponse } from "@/backend/providers/cvm-http";

it("preserves valid Retry-After data on a rate-limited CVM response", () => {
  expect(() => checkCvmResponse(new Response(null), "DFP")).not.toThrow();
  expect(() =>
    checkCvmResponse(new Response(null, { status: 503 }), "ITR"),
  ).toThrow("CVM ITR request failed: 503");
  for (const delay of [undefined, 45]) {
    const response = new Response(null, {
      status: 429,
      headers: delay === undefined ? {} : { "retry-after": String(delay) },
    });
    try {
      checkCvmResponse(response, "CAD");
      throw new Error("expected the source to reject");
    } catch (error) {
      expect(error).toMatchObject({
        statusCode: 429,
        retryAfterSeconds: delay,
      });
    }
  }
});
