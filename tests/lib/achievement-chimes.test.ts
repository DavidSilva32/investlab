// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  achievementChimeKinds,
  achievementChimeSampleRate as rate,
  createAchievementChimePlayer,
  renderAchievementChime,
} from "@/lib/achievement-chimes";

const at = (samples: Float32Array, start: number, midi: number) => {
  const omega = (2 * Math.PI * 440 * 2 ** ((midi - 69) / 12)) / rate;
  const beginning = Math.round(start * rate);
  const count = Math.round(0.074 * rate);
  let x = 0;
  let y = 0;
  for (let i = 0; i < count; i++) {
    const sample = samples[beginning + i]!;
    x += sample * Math.cos(omega * i);
    y += sample * Math.sin(omega * i);
  }
  return (2 * Math.hypot(x, y)) / count;
};

describe("the original sounds", () => {
  it("renders short, balanced mono audio deterministically, without clipping or clicks at the ends", () => {
    const distinct = new Set<number>();
    for (const kind of achievementChimeKinds) {
      const pcm = renderAchievementChime(kind);
      expect(pcm).toEqual(renderAchievementChime(kind));
      expect(pcm.length / rate).toBeGreaterThanOrEqual(0.8);
      expect(pcm.length / rate).toBeLessThanOrEqual(1.5);
      expect(Math.max(...pcm.map(Math.abs))).toBeLessThan(0.241);
      expect(
        Math.sqrt(
          pcm.reduce((sum, sample) => sum + sample ** 2, 0) / pcm.length,
        ),
      ).toBeCloseTo(0.052, 2);
      expect(pcm[0]).toBe(0);
      expect(pcm.at(-1)).toBe(0);
      distinct.add(pcm.length);
    }
    expect(distinct.size).toBe(achievementChimeKinds.length);
  });

  it("gives review two pitched notes and a separate low stamp, and the lighthouse a four-note ascent", () => {
    const review = renderAchievementChime("first-month-reviewed");
    expect(at(review, 0.025, 73)).toBeGreaterThan(0.06);
    expect(at(review, 0.245, 80)).toBeGreaterThan(0.06);
    expect(at(review, 0.483, 49)).toBeGreaterThan(0.01);

    const lighthouse = renderAchievementChime("reserve-lighthouse");
    for (const [start, pitch] of [
      [0.025, 76],
      [0.155, 80],
      [0.294, 83],
      [0.482, 85],
    ] as const) {
      expect(at(lighthouse, start, pitch)).toBeGreaterThan(0.045);
    }
  });

  it("keeps the wealth motif while adding harmony to higher milestones", () => {
    for (const kind of [
      "wealth-10000",
      "wealth-50000",
      "wealth-100000",
    ] as const) {
      const samples = renderAchievementChime(kind);
      for (const [start, pitch] of [
        [0.025, 62],
        [0.195, 66],
        [0.385, 69],
      ] as const) {
        expect(at(samples, start, pitch)).toBeGreaterThan(0.04);
      }
    }
    const quiet = renderAchievementChime("wealth-10000");
    const middle = renderAchievementChime("wealth-50000");
    const deeper = renderAchievementChime("wealth-100000");
    expect(at(middle, 0.035, 50)).toBeGreaterThan(2 * at(quiet, 0.035, 50));
    expect(at(deeper, 0.21, 54)).toBeGreaterThan(2 * at(middle, 0.21, 54));
  });
});

function audioFixture(state: AudioContextState = "running") {
  const node = {
    start: vi.fn(),
    stop: vi.fn(),
    connect: vi.fn(),
    disconnect: vi.fn(),
    onended: null as (() => void) | null,
    buffer: null as AudioBuffer | null,
  };
  const context = {
    state,
    destination: { name: "fixture" },
    close: vi.fn(async () => {}),
    resume: vi.fn(async () => {}),
    createBuffer: vi.fn(
      (channels: number, length: number, sampleRate: number) => {
        const pcm = new Float32Array(length);
        return {
          getChannelData: () => pcm,
          numberOfChannels: channels,
          duration: length / sampleRate,
        };
      },
    ),
    createBufferSource: vi.fn(() => node),
  };
  return { node, context };
}

function bindAudio(...contexts: ReturnType<typeof audioFixture>["context"][]) {
  const construct = vi.fn(function () {
    return contexts.shift()!;
  });
  vi.stubGlobal("AudioContext", construct);
  return construct;
}

describe("an explicit, cancellable chime player", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(document, "hasFocus").mockReturnValue(true);
    vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
    vi.stubGlobal("navigator", { userActivation: { isActive: true } });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("is silent until called, replaces quick play calls, and stops only its own sound", () => {
    const first = audioFixture();
    const second = audioFixture();
    const construct = bindAudio(first.context, second.context);

    const player = createAchievementChimePlayer();
    const otherPlayer = createAchievementChimePlayer();
    expect(construct).not.toHaveBeenCalled();
    player.play("first-month-reviewed");
    expect(first.node.start).toHaveBeenCalledOnce();
    expect(first.context.createBuffer).toHaveBeenCalledWith(
      1,
      Math.round(0.98 * rate),
      rate,
    );
    expect(
      first.node.buffer?.getChannelData(0).some((value) => value !== 0),
    ).toBe(true);
    otherPlayer.stop();
    expect(first.node.stop).not.toHaveBeenCalled();

    player.play("reserve-lighthouse");
    expect(first.node.stop).toHaveBeenCalledOnce();
    expect(first.node.disconnect).toHaveBeenCalledOnce();
    expect(first.context.close).toHaveBeenCalledOnce();
    expect(second.node.start).toHaveBeenCalledOnce();
    player.stop();
    player.stop();
    expect(second.node.stop).toHaveBeenCalledOnce();
    expect(second.context.close).toHaveBeenCalledOnce();
  });

  it("releases resources on natural completion and on the fallback deadline", () => {
    const first = audioFixture();
    const second = audioFixture();
    bindAudio(first.context, second.context);
    const player = createAchievementChimePlayer();
    player.play("wealth-10000");
    first.node.onended?.();
    expect(first.node.stop).not.toHaveBeenCalled();
    expect(first.context.close).toHaveBeenCalledOnce();
    player.play("wealth-50000");
    vi.advanceTimersByTime(2_000);
    expect(second.node.stop).toHaveBeenCalledOnce();
    expect(second.context.close).toHaveBeenCalledOnce();
  });

  it("ignores callbacks already queued for a dismissed or replaced play", async () => {
    const pending = audioFixture("suspended");
    const playing = audioFixture();
    const replay = audioFixture();
    let rejectResume: (error: Error) => void = () => {};
    pending.context.resume.mockImplementationOnce(
      () =>
        new Promise<void>((_, reject) => {
          rejectResume = reject;
        }),
    );
    bindAudio(pending.context, playing.context, replay.context);
    const player = createAchievementChimePlayer();
    player.play("first-month-reviewed");
    player.play("wealth-10000");
    rejectResume(new Error("late rejection"));
    await Promise.resolve();
    expect(pending.context.close).toHaveBeenCalledOnce();
    expect(playing.node.stop).not.toHaveBeenCalled();

    const queued = playing.node.onended;
    player.play("reserve-lighthouse");
    queued?.();
    expect(playing.context.close).toHaveBeenCalledOnce();
    expect(replay.node.stop).not.toHaveBeenCalled();
    player.stop();
  });

  it("refuses to start out of focus and stops immediately on blur or hiding", () => {
    const first = audioFixture();
    const second = audioFixture();
    const construct = bindAudio(first.context, second.context);
    const player = createAchievementChimePlayer();
    vi.mocked(document.hasFocus).mockReturnValue(false);
    player.play("wealth-10000");
    expect(construct).not.toHaveBeenCalled();

    vi.mocked(document.hasFocus).mockReturnValue(true);
    player.play("wealth-10000");
    document.dispatchEvent(new Event("visibilitychange"));
    expect(first.node.stop).not.toHaveBeenCalled();
    window.dispatchEvent(new Event("blur"));
    expect(first.node.stop).toHaveBeenCalledOnce();

    player.play("wealth-50000");
    vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    document.dispatchEvent(new Event("visibilitychange"));
    expect(second.node.stop).toHaveBeenCalledOnce();
    player.play("wealth-100000");
    expect(construct).toHaveBeenCalledTimes(2);
  });

  it("primes silently on a gesture and reuses the running context on the automatic reveal", async () => {
    const fixture = audioFixture("suspended");
    fixture.context.resume.mockImplementationOnce(async () => {
      fixture.context.state = "running";
    });
    const construct = bindAudio(fixture.context);
    const player = createAchievementChimePlayer();
    player.prime();
    player.prime();
    await vi.advanceTimersByTimeAsync(0);
    player.prime();
    expect(fixture.context.resume).toHaveBeenCalledOnce();
    expect(fixture.node.start).not.toHaveBeenCalled();

    vi.stubGlobal("navigator", { userActivation: { isActive: false } });
    player.play("reserve-lighthouse");
    expect(construct).toHaveBeenCalledOnce();
    expect(fixture.node.start).toHaveBeenCalledOnce();
    player.stop();
    expect(fixture.context.close).not.toHaveBeenCalled();
    player.dispose();
    expect(fixture.context.close).toHaveBeenCalledOnce();
  });

  it("does not prime without a permitted gesture and absorbs interruption during priming and disposal", async () => {
    const fixture = audioFixture("suspended");
    fixture.context.resume.mockRejectedValueOnce(new Error("autoplay"));
    fixture.context.close.mockRejectedValueOnce(new Error("closed"));
    const construct = bindAudio(fixture.context);
    const player = createAchievementChimePlayer();
    vi.stubGlobal("navigator", { userActivation: { isActive: false } });
    player.prime();
    expect(construct).not.toHaveBeenCalled();

    vi.stubGlobal("navigator", { userActivation: { isActive: true } });
    player.prime();
    player.dispose();
    player.dispose();
    await vi.advanceTimersByTimeAsync(0);

    expect(fixture.context.resume).toHaveBeenCalledOnce();
    expect(fixture.context.close).toHaveBeenCalledOnce();
    expect(fixture.node.start).not.toHaveBeenCalled();
  });

  it("does not attempt to resume a suspended context without an active user gesture", () => {
    const { node, context } = audioFixture("suspended");
    bindAudio(context);
    vi.stubGlobal("navigator", { userActivation: { isActive: false } });
    createAchievementChimePlayer().play("reserve-lighthouse");
    expect(context.resume).not.toHaveBeenCalled();
    expect(node.start).not.toHaveBeenCalled();
    expect(context.close).toHaveBeenCalledOnce();
  });

  it("starts only if the native gate resumes while active; cancellation blocks a late resume", async () => {
    const first = audioFixture("suspended");
    const second = audioFixture("suspended");
    let resumeLater = () => {};
    first.context.resume.mockImplementationOnce(async () => {
      first.context.state = "running";
    });
    second.context.resume.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          resumeLater = () => {
            second.context.state = "running";
            resolve();
          };
        }),
    );
    bindAudio(first.context, second.context);
    const player = createAchievementChimePlayer();
    player.play("first-month-reviewed");
    await Promise.resolve();
    expect(first.node.start).toHaveBeenCalledOnce();
    player.play("wealth-100000");
    expect(second.node.start).not.toHaveBeenCalled();
    vi.advanceTimersByTime(251);
    resumeLater();
    await Promise.resolve();
    expect(second.node.start).not.toHaveBeenCalled();
    expect(second.context.close).toHaveBeenCalledOnce();
  });

  it("stays silent when a browser without userActivation rejects (or does not actually resume)", async () => {
    const first = audioFixture("suspended");
    const second = audioFixture("suspended");
    vi.stubGlobal("navigator", {});
    first.context.resume.mockRejectedValueOnce(new Error("blocked"));
    first.context.close.mockRejectedValueOnce(new Error("already closed"));
    bindAudio(first.context, second.context);
    const player = createAchievementChimePlayer();
    player.play("reserve-lighthouse");
    await Promise.resolve();
    expect(first.node.start).not.toHaveBeenCalled();
    expect(first.context.close).toHaveBeenCalledOnce();
    player.play("reserve-lighthouse");
    await Promise.resolve();
    expect(second.node.start).not.toHaveBeenCalled();
    expect(second.context.close).toHaveBeenCalledOnce();
  });

  it("ignores synchronous exceptions and browsers without audio support", () => {
    const first = audioFixture("suspended");
    const second = audioFixture();
    first.context.resume.mockImplementationOnce(() => {
      throw new Error("blocked");
    });
    second.node.start.mockImplementationOnce(() => {
      throw new Error("device");
    });
    const player = createAchievementChimePlayer();
    vi.stubGlobal("AudioContext", undefined);
    expect(() => player.play("wealth-10000")).not.toThrow();
    bindAudio(first.context, second.context);
    expect(() => player.play("wealth-50000")).not.toThrow();
    expect(first.context.close).toHaveBeenCalledOnce();
    expect(() => player.play("wealth-100000")).not.toThrow();
    expect(second.context.close).toHaveBeenCalledOnce();
  });

  it("is safe in a pre-render without browser objects", () => {
    const construct = vi.fn();
    vi.stubGlobal("AudioContext", construct);
    vi.stubGlobal("window", undefined);
    createAchievementChimePlayer().play("wealth-10000");
    expect(construct).not.toHaveBeenCalled();
  });
});
