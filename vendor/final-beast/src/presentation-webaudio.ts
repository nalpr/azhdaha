import { Effect } from "effect";
import type { AudioPlanEntry } from "./presentation";

export type PresentationAudioDevice = Readonly<{
  unlock: () => void;
  apply: (plan: readonly AudioPlanEntry[]) => void;
  pulse: (entry: AudioPlanEntry) => void;
  silence: () => void;
  setMuted: (value: boolean) => void;
  muted: () => boolean;
  state: () => string;
  close: Effect.Effect<void>;
}>;

type Voice = {
  readonly oscillator: OscillatorNode;
  readonly gain: GainNode;
  readonly loop: boolean;
  currentGain: number;
};

/** A browser device at the edge. Policy, attenuation and plan stay renderer-free. */
export function webAudioPresentationDevice(maxVoices = 8): PresentationAudioDevice {
  let context: AudioContext | undefined;
  let failed = false;
  let silent = false;
  const voices = new Map<string, Voice>();

  const stop = (id: string) => {
    const voice = voices.get(id);
    if (!voice) return;
    try {
      voice.oscillator.stop();
    } catch {
      // Already ended.
    }
    voice.oscillator.disconnect();
    voice.gain.disconnect();
    voices.delete(id);
  };

  const start = (entry: AudioPlanEntry) => {
    if (!context || context.state !== "running" || silent) return;
    if (voices.size >= maxVoices) {
      const quietest = [...voices.entries()].sort((a, b) => a[1].currentGain - b[1].currentGain)[0];
      if (!quietest || quietest[1].currentGain >= entry.gain) return;
      stop(quietest[0]);
    }
    const now = context.currentTime;
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = "triangle";
    oscillator.frequency.value = entry.frequency;
    const duration = entry.durationMs / 1000;
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(Math.max(0.0001, entry.gain), now + 0.012);
    if (!entry.loop) gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    oscillator.connect(gain).connect(context.destination);
    oscillator.start(now);
    if (!entry.loop) oscillator.stop(now + duration);
    oscillator.onended = () => {
      if (voices.get(entry.id)?.oscillator === oscillator) {
        oscillator.disconnect();
        gain.disconnect();
        voices.delete(entry.id);
      }
    };
    voices.set(entry.id, { oscillator, gain, loop: entry.loop, currentGain: entry.gain });
  };

  const apply = (plan: readonly AudioPlanEntry[]) => {
    if (!context || context.state !== "running") return;
    const live = new Set(plan.map(({ id }) => id));
    for (const id of [...voices.keys()]) if (!live.has(id)) stop(id);
    for (const entry of plan) {
      const voice = voices.get(entry.id);
      if (!voice) {
        start(entry);
        continue;
      }
      voice.currentGain = entry.gain;
      voice.gain.gain.setTargetAtTime(Math.max(0.0001, entry.gain), context.currentTime, 0.03);
      voice.oscillator.frequency.setTargetAtTime(entry.frequency, context.currentTime, 0.03);
    }
  };

  const silence = () => {
    for (const id of [...voices.keys()]) stop(id);
  };

  return {
    unlock: () => {
      try {
        context ??= new AudioContext();
        void context.resume().then(
          () => {
            failed = false;
          },
          () => {
            failed = true;
          },
        );
      } catch {
        failed = true;
      }
    },
    apply,
    pulse: (entry) => {
      // A pulse replaces whatever voice held this id, including a tracked loop.
      stop(entry.id);
      start({ ...entry, loop: false });
    },
    silence,
    setMuted: (value) => {
      silent = value;
      if (silent) silence();
    },
    muted: () => silent,
    state: () => (failed ? "unavailable" : (context?.state ?? "awaiting gesture")),
    close: Effect.promise(async () => {
      silence();
      if (context && context.state !== "closed") await context.close();
    }),
  };
}
