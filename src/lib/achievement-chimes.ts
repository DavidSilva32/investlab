/** Original synthesized sound motifs. No recordings, samples or network resources. */
export const achievementChimeKinds = [
  "first-month-reviewed",
  "reserve-lighthouse",
  "wealth-10000",
  "wealth-50000",
  "wealth-100000",
] as const;

export type AchievementChimeKind = (typeof achievementChimeKinds)[number];

export const achievementChimeSampleRate = 22_050;

type Tone = readonly [
  onset: number,
  midi: number,
  duration: number,
  amplitude: number,
  shimmer: number,
];

const wealthMotif: readonly Tone[] = [
  [0, 62, 0.5, 0.69, 0.08],
  [0.17, 66, 0.56, 0.62, 0.12],
  [0.36, 69, 0.73, 0.74, 0.14],
];

const scores: Record<
  AchievementChimeKind,
  { duration: number; tones: readonly Tone[] }
> = {
  "first-month-reviewed": {
    duration: 0.98,
    tones: [
      [0, 73, 0.38, 0.68, 0.05],
      [0.22, 80, 0.67, 0.8, 0.09],
    ],
  },
  "reserve-lighthouse": {
    duration: 1.28,
    tones: [
      [0, 76, 0.43, 0.57, 0.26],
      [0.13, 80, 0.44, 0.48, 0.31],
      [0.27, 83, 0.52, 0.48, 0.28],
      [0.46, 85, 0.77, 0.67, 0.31],
    ],
  },
  "wealth-10000": { duration: 1.14, tones: wealthMotif },
  "wealth-50000": {
    duration: 1.22,
    tones: [
      ...wealthMotif,
      [0.015, 50, 0.56, 0.27, 0.04],
      [0.375, 81, 0.73, 0.18, 0.19],
    ],
  },
  "wealth-100000": {
    duration: 1.34,
    tones: [
      ...wealthMotif,
      [0.015, 50, 0.65, 0.33, 0.05],
      [0.185, 54, 0.66, 0.25, 0.06],
      [0.375, 57, 0.88, 0.29, 0.08],
      [0.385, 81, 0.89, 0.23, 0.19],
    ],
  },
};

function mixTone(
  samples: Float32Array,
  [onset, midi, duration, amplitude, shimmer]: Tone,
) {
  const frequency = 440 * 2 ** ((midi - 69) / 12);
  const start = Math.round(onset * achievementChimeSampleRate);
  const length = Math.round(duration * achievementChimeSampleRate);
  for (let i = 0; i < length; i++) {
    const time = i / achievementChimeSampleRate;
    const phase = 2 * Math.PI * frequency * time;
    const attack = Math.min(time / 0.012, 1);
    const release = Math.min((duration - time) / 0.14, 1);
    const tone =
      Math.sin(phase) +
      0.15 * Math.sin(2 * phase) +
      shimmer * Math.exp(-8 * time) * Math.sin(3 * phase);
    samples[start + i]! +=
      amplitude * attack * release * Math.exp(-3.8 * time) * tone;
  }
}

function mixStamp(samples: Float32Array) {
  const start = Math.round(0.47 * achievementChimeSampleRate);
  const length = Math.round(0.17 * achievementChimeSampleRate);
  for (let i = 0; i < length; i++) {
    const time = i / achievementChimeSampleRate;
    // A rounded downward chirp, not a recorded impact or a harsh click.
    const phase = 2 * Math.PI * (163 * time - 195 * time * time);
    const envelope =
      Math.min(time / 0.008, 1) *
      Math.min((0.17 - time) / 0.035, 1) *
      Math.exp(-22 * time);
    samples[start + i]! +=
      0.67 * envelope * (Math.sin(phase) + 0.2 * Math.sin(2 * phase));
  }
}

/** PCM available for deterministic listening previews or synthetic tests. */
export function renderAchievementChime(kind: AchievementChimeKind) {
  const { duration, tones } = scores[kind];
  const samples = new Float32Array(
    Math.round(duration * achievementChimeSampleRate),
  );
  tones.forEach((tone) => mixTone(samples, tone));
  if (kind === "first-month-reviewed") mixStamp(samples);

  let peak = 0;
  let power = 0;
  for (const sample of samples) {
    peak = Math.max(peak, Math.abs(sample));
    power += sample * sample;
  }
  const rms = Math.sqrt(power / samples.length);
  const gain = Math.min(0.052 / rms, 0.24 / peak);
  return samples.map((sample) => sample * gain);
}

function canHearChime() {
  return document.visibilityState === "visible" && document.hasFocus();
}

/**
 * Create a silent, independent player. A native gesture can prime the audio
 * device; only play() at the reveal makes a sound. Dispose on account change.
 */
export function createAchievementChimePlayer() {
  let stopCurrent: (() => void) | null = null;
  let primed: AudioContext | null = null;
  let priming: Promise<void> | null = null;

  function prime() {
    if (
      !canHearChime() ||
      window.navigator.userActivation?.isActive === false
    ) {
      return;
    }
    try {
      const context = (primed ??= new window.AudioContext());
      if (context.state !== "running" && !priming) {
        const pending = context
          .resume()
          .catch(() => undefined)
          .finally(() => {
            if (priming === pending) priming = null;
          });
        priming = pending;
      }
    } catch {
      // Browsers with no Web Audio still display the whole celebration.
    }
  }

  function dispose() {
    stop();
    void primed?.close().catch(() => undefined);
    primed = null;
    priming = null;
  }

  function stop() {
    stopCurrent?.();
  }

  function play(kind: AchievementChimeKind) {
    stop();
    if (typeof window === "undefined" || !canHearChime()) return;

    let context: AudioContext;
    const readyContext = primed?.state === "running" ? primed : null;
    try {
      context = readyContext ?? new window.AudioContext();
    } catch {
      return;
    }

    let source: AudioBufferSourceNode | null = null;
    let deadline: number | undefined;

    function release() {
      if (stopCurrent !== cancel) return;
      stopCurrent = null;
      window.clearTimeout(deadline);
      window.removeEventListener("blur", cancel);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      if (source) {
        source.onended = null;
        source.disconnect();
      }
      if (!readyContext) void context.close().catch(() => undefined);
    }

    function cancel() {
      if (stopCurrent === cancel) source?.stop();
      release();
    }

    function onVisibilityChange() {
      if (!canHearChime()) cancel();
    }

    function start() {
      if (stopCurrent !== cancel) return;
      window.clearTimeout(deadline);
      if (context.state !== "running" || !canHearChime()) {
        cancel();
        return;
      }

      try {
        const samples = renderAchievementChime(kind);
        const buffer = context.createBuffer(
          1,
          samples.length,
          achievementChimeSampleRate,
        );
        buffer.getChannelData(0).set(samples);
        const node = context.createBufferSource();
        node.buffer = buffer;
        node.connect(context.destination);
        node.onended = release;
        node.start();
        source = node;
        deadline = window.setTimeout(cancel, buffer.duration * 1_000 + 100);
      } catch {
        release();
      }
    }

    stopCurrent = cancel;
    window.addEventListener("blur", cancel);
    document.addEventListener("visibilitychange", onVisibilityChange);

    if (context.state === "running") {
      start();
    } else {
      // A suspended context without an active gesture is not retried later.
      // On browsers without userActivation, let the native resume gate decide.
      if (window.navigator.userActivation?.isActive === false) {
        cancel();
        return;
      }
      // Never allow a permission/interruption delay to turn into a late chime.
      deadline = window.setTimeout(cancel, 250);
      try {
        void context.resume().then(start, cancel);
      } catch {
        cancel();
      }
    }
  }

  return { play, stop, prime, dispose };
}
