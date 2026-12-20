// The race's sounds, made by Web Audio: no file to load. Silent where the browser has no Web Audio (tests).

let audio: AudioContext | null = null;

/**
 * Creates or wakes the audio: call it from a click. A browser keeps the sound off until the page is clicked, and the
 * first light only comes a second later.
 */
export function unlockAudio() {
  if (typeof AudioContext === "undefined") return;
  audio ??= new AudioContext();
  if (audio.state === "suspended") void audio.resume();
}

type ToneOptions = {
  /** When it starts, on the audio clock; `delayMs` from now when not given. */
  at?: number;
  delayMs?: number;
  type?: OscillatorType;
  volume?: number;
};

/** A tone of `frequency` Hz, `ms` long. Returns its last node, which `disconnect` silences. */
function tone(frequency: number, ms: number, { at, delayMs = 0, type = "square", volume = 0.1 }: ToneOptions = {}) {
  unlockAudio();
  if (!audio) return null;
  const start = at ?? audio.currentTime + delayMs / 1000;
  const end = start + ms / 1000;
  const oscillator = audio.createOscillator();
  const gain = audio.createGain();
  oscillator.type = type;
  oscillator.frequency.value = frequency;
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(volume, start + 0.01);
  gain.gain.setValueAtTime(volume, Math.max(start + 0.01, end - 0.05));
  gain.gain.exponentialRampToValueAtTime(0.0001, end);
  oscillator.connect(gain).connect(audio.destination);
  oscillator.start(start);
  oscillator.stop(end);
  return gain;
}

/**
 * The time on the audio clock of a sound heard at `at` on the page's clock (`performance.now()`). The output has its
 * latency, from tens of ms to hundreds with Bluetooth: a sound started now is heard later. The output timestamp gives
 * it; without one, the latency the context tells.
 */
function audioTimeOf(context: AudioContext, at: number): number {
  const stamp = context.getOutputTimestamp?.();
  if (stamp?.performanceTime && stamp.contextTime !== undefined) {
    return stamp.contextTime + (at - stamp.performanceTime) / 1000;
  }
  const latency = context.outputLatency || context.baseLatency || 0;
  return context.currentTime + (at - performance.now()) / 1000 - latency;
}

/**
 * The countdown's sounds, set ahead on the audio clock so that they are heard when the lights come on: a beep at each
 * of `plan`'s red lights, a chord at its last time, green. Times already gone are left out. Returns what silences them.
 */
export function countdownSounds(plan: readonly number[]): () => void {
  unlockAudio();
  const context = audio;
  if (!context) return () => {};
  let stopped = false;
  const nodes: (AudioNode | null)[] = [];
  const schedule = () => {
    if (stopped) return;
    const now = performance.now();
    plan.forEach((at, i) => {
      if (at < now - 30) return;
      const when = Math.max(context.currentTime, audioTimeOf(context, at));
      if (i < plan.length - 1) nodes.push(tone(440, 180, { at: when }));
      else nodes.push(tone(880, 750, { at: when }), tone(1320, 750, { at: when, volume: 0.06 }));
    });
  };
  // A context waking up has a clock that does not run yet: wait for it.
  if (context.state === "running") schedule();
  else void context.resume().then(schedule, () => {});
  return () => {
    stopped = true;
    for (const node of nodes) node?.disconnect();
  };
}

/** Yellow flag: a two-tone alarm. */
export function yellowSound() {
  for (let i = 0; i < 3; i++) {
    tone(988, 160, { delayMs: i * 360, type: "sawtooth", volume: 0.07 });
    tone(740, 160, { delayMs: i * 360 + 180, type: "sawtooth", volume: 0.07 });
  }
}

/** The finish: a short fanfare. */
export function finishSound() {
  const notes = [523, 659, 784, 1047];
  notes.forEach((frequency, i) => tone(frequency, i === notes.length - 1 ? 600 : 140, { delayMs: i * 150, type: "triangle", volume: 0.15 }));
}
