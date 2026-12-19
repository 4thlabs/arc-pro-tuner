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

/** A tone of `frequency` Hz, `ms` long, starting `delayMs` from now. */
function tone(frequency: number, ms: number, { delayMs = 0, type = "square" as OscillatorType, volume = 0.1 } = {}) {
  unlockAudio();
  if (!audio) return;
  const start = audio.currentTime + delayMs / 1000;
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
}

/** A red light comes on. */
export const lightSound = () => tone(440, 180);

/** Green: a higher, longer chord. */
export function goSound() {
  tone(880, 750);
  tone(1320, 750, { volume: 0.06 });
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
