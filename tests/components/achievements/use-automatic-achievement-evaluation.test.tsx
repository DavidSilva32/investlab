// @vitest-environment jsdom
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { StrictMode, type PropsWithChildren } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  notifyAchievementEvidenceUpdated,
  useAutomaticAchievementEvaluation,
} from "@/components/achievements/use-automatic-achievement-evaluation";

function deferred<T>() {
  let resolve!: (response: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((finish, fail) => {
    resolve = finish;
    reject = fail;
  });
  return { promise, resolve, reject };
}

const result = (earned: boolean) => Response.json({ earned });
const request = vi.fn<typeof fetch>();
let online: boolean;

beforeEach(() => {
  request.mockReset();
  online = true;
  vi.spyOn(navigator, "onLine", "get").mockImplementation(() => online);
  vi.stubGlobal("fetch", request);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function flush(action: () => void = () => {}) {
  await act(async () => action());
}

const connectionRestored = () => window.dispatchEvent(new Event("online"));

it("runs once for the initial authenticated context and does not use focus or route effects", async () => {
  request.mockImplementation(async () => result(false));
  const onEarned = vi.fn();
  const owner = "synthetic-owner";
  function Strict({ children }: PropsWithChildren) {
    return <StrictMode>{children}</StrictMode>;
  }
  const { rerender } = renderHook(
    (callback) =>
      useAutomaticAchievementEvaluation({
        accountId: owner,
        enabled: true,
        onEarned: callback,
      }),
    { initialProps: onEarned, wrapper: Strict },
  );
  await waitFor(() => expect(request).toHaveBeenCalledOnce());
  expect(request).toHaveBeenCalledExactlyOnceWith(
    "/api/portfolio/achievements/evaluate",
    {
      method: "POST",
      cache: "no-store",
      headers: { "x-portfolio-expected-owner": owner },
      signal: expect.any(AbortSignal),
    },
  );
  await flush(() => {
    window.dispatchEvent(new Event("focus"));
    window.dispatchEvent(new PopStateEvent("popstate"));
    document.dispatchEvent(new Event("visibilitychange"));
    connectionRestored();
    rerender(vi.fn());
  });
  expect(request).toHaveBeenCalledOnce();
  expect(onEarned).not.toHaveBeenCalled();
});

it("does not request for a missing owner or disabled context", async () => {
  const onEarned = vi.fn();
  const { rerender } = renderHook(useAutomaticAchievementEvaluation, {
    initialProps: { accountId: null as string | null, enabled: true, onEarned },
  });
  await flush(notifyAchievementEvidenceUpdated);
  rerender({ accountId: "synthetic-owner", enabled: false, onEarned });
  await flush(connectionRestored);
  expect(request).not.toHaveBeenCalled();
});

it("coalesces explicit evidence updates during a request and notifies only newly earned results", async () => {
  const previous = deferred<Response>();
  request
    .mockReturnValueOnce(previous.promise)
    .mockImplementation(async () => result(true));
  const original = vi.fn();
  const latest = vi.fn();
  const props = {
    accountId: "synthetic-owner",
    enabled: true,
    onEarned: original,
  };
  const { rerender } = renderHook(useAutomaticAchievementEvaluation, {
    initialProps: props,
  });
  await waitFor(() => expect(request).toHaveBeenCalledOnce());
  rerender({ ...props, onEarned: latest });
  await flush(() => {
    notifyAchievementEvidenceUpdated();
    notifyAchievementEvidenceUpdated();
  });
  expect(request).toHaveBeenCalledOnce();
  await flush(() => previous.resolve(result(false)));
  await waitFor(() => expect(latest).toHaveBeenCalledOnce());
  expect(original).not.toHaveBeenCalled();
  expect(request).toHaveBeenCalledTimes(2);

  // One award does not freeze future milestones in the same session.
  request.mockImplementation(async () => result(false));
  await flush(notifyAchievementEvidenceUpdated);
  expect(request).toHaveBeenCalledTimes(3);
  expect(latest).toHaveBeenCalledOnce();
});

it("waits for a connection and retries failed work only when online or with new evidence", async () => {
  online = false;
  const onEarned = vi.fn();
  request
    .mockRejectedValueOnce(new TypeError("Synthetic connection loss"))
    .mockResolvedValueOnce(new Response(null, { status: 503 }))
    .mockImplementation(async () => result(true));
  renderHook(() =>
    useAutomaticAchievementEvaluation({
      accountId: "synthetic-owner",
      enabled: true,
      onEarned,
    }),
  );
  await flush(notifyAchievementEvidenceUpdated);
  expect(request).not.toHaveBeenCalled();
  online = true;
  await flush(connectionRestored);
  expect(request).toHaveBeenCalledOnce();
  expect(onEarned).not.toHaveBeenCalled();
  await flush(() => window.dispatchEvent(new Event("focus")));
  expect(request).toHaveBeenCalledOnce();
  await flush(connectionRestored);
  expect(request).toHaveBeenCalledTimes(2);
  expect(onEarned).not.toHaveBeenCalled();
  await flush(notifyAchievementEvidenceUpdated);
  expect(request).toHaveBeenCalledTimes(3);
  expect(onEarned).toHaveBeenCalledOnce();
  await flush(connectionRestored);
  expect(request).toHaveBeenCalledTimes(3);
});

it("aborts switched owners or gates without notifying the next context or replaying old evidence", async () => {
  const first = deferred<Response>();
  const second = deferred<Response>();
  request
    .mockReturnValueOnce(first.promise)
    .mockReturnValueOnce(second.promise);
  const onEarned = vi.fn();
  const props = { accountId: "synthetic-first", enabled: true, onEarned };
  const { rerender } = renderHook(useAutomaticAchievementEvaluation, {
    initialProps: props,
  });
  await waitFor(() => expect(request).toHaveBeenCalledOnce());
  const oldSignal = request.mock.calls[0][1]?.signal;
  await flush(notifyAchievementEvidenceUpdated);
  rerender({ ...props, accountId: "synthetic-second" });
  await waitFor(() => expect(request).toHaveBeenCalledTimes(2));
  expect(oldSignal?.aborted).toBe(true);
  expect(request.mock.calls[1][1]?.headers).toEqual({
    "x-portfolio-expected-owner": "synthetic-second",
  });
  await flush(() => first.resolve(result(true)));
  expect(request).toHaveBeenCalledTimes(2);
  expect(onEarned).not.toHaveBeenCalled();
  const secondSignal = request.mock.calls[1][1]?.signal;
  rerender({ ...props, accountId: "synthetic-second", enabled: false });
  expect(secondSignal?.aborted).toBe(true);
  await flush(() => {
    second.reject(new Error("Aborted fetch"));
    notifyAchievementEvidenceUpdated();
  });
  expect(request).toHaveBeenCalledTimes(2);
  expect(onEarned).not.toHaveBeenCalled();
});
