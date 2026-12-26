import { noteFrequency } from './parser';
import { guessInstrument } from './synth';
import type { NoteEvent, ParsedSong } from './types';

export const WAV_MAX_DURATION_SECONDS = 600;
const WAV_SAMPLE_RATE = 44100;
const WAV_TAIL_SECONDS = 1.2;
const TAU = Math.PI * 2;
const DECAY_K = -4.6;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

type WaveKind = 'sin' | 'tri' | 'saw' | 'sq';

interface PartialSpec {
  ratio: number;
  amp: number;
  wave: WaveKind;
  attack: number;
  hold?: number;
  decay: number;
  fm?: { ratio: number; depth: number; decay: number };
  vibrato?: { rate: number; depth: number };
  tremolo?: { rate: number; depth: number };
}

interface StereoBuffers {
  left: Float32Array;
  right: Float32Array;
}

function trumpetPartials(sawMix: number, hold: number, decay: number): PartialSpec[] {
  return [
    { ratio: 1, amp: 0.3 * sawMix, wave: 'saw', attack: 0.035, hold, decay },
    { ratio: 1, amp: 0.42 - 0.3 * sawMix, wave: 'tri', attack: 0.035, hold, decay },
  ];
}

/** Instrument recipes mirroring the Web Audio synth, expressed as partials. */
const PARTIALS: Record<number, PartialSpec[]> = {
  0: [
    { ratio: 1, amp: 0.55, wave: 'tri', attack: 0.004, decay: 0.75 },
    { ratio: 2, amp: 0.12, wave: 'sin', attack: 0.004, decay: 0.35 },
  ],
  1: [
    { ratio: 1, amp: 0.4, wave: 'tri', attack: 0.006, decay: 0.55 },
    { ratio: 0.5, amp: 0.28, wave: 'sin', attack: 0.006, decay: 0.4 },
  ],
  5: [
    { ratio: 1, amp: 0.208, wave: 'saw', attack: 0.003, decay: 0.55 },
    { ratio: 1, amp: 0.112, wave: 'tri', attack: 0.003, decay: 0.55 },
    { ratio: 2, amp: 0.1, wave: 'sin', attack: 0.003, decay: 0.28 },
  ],
  6: [
    {
      ratio: 1,
      amp: 0.42,
      wave: 'sin',
      attack: 0.045,
      hold: 0.2,
      decay: 0.22,
      vibrato: { rate: 5, depth: 0.5 },
    },
    { ratio: 2, amp: 0.06, wave: 'tri', attack: 0.05, hold: 0.18, decay: 0.2 },
  ],
  7: [
    {
      ratio: 1,
      amp: 0.4,
      wave: 'sin',
      attack: 0.002,
      decay: 1.05,
      fm: { ratio: 2.76, depth: 1.2, decay: 0.7 },
    },
    { ratio: 2, amp: 0.12, wave: 'sin', attack: 0.002, decay: 0.45 },
  ],
  8: [
    { ratio: 1, amp: 0.35, wave: 'sin', attack: 0.002, decay: 0.9 },
    { ratio: 2.5, amp: 0.12, wave: 'sin', attack: 0.002, decay: 0.55 },
    { ratio: 4.2, amp: 0.06, wave: 'sin', attack: 0.002, decay: 0.35 },
  ],
  9: [
    { ratio: 1, amp: 0.5, wave: 'sin', attack: 0.002, decay: 0.25 },
    { ratio: 3, amp: 0.16, wave: 'sin', attack: 0.002, decay: 0.12 },
    { ratio: 2, amp: 0.08, wave: 'tri', attack: 0.002, decay: 0.15 },
  ],
  10: [
    {
      ratio: 1,
      amp: 0.35,
      wave: 'sin',
      attack: 0.002,
      decay: 0.45,
      fm: { ratio: 3.5, depth: 0.9, decay: 0.28 },
    },
  ],
  11: [
    { ratio: 1, amp: 0.18, wave: 'sq', attack: 0.002, decay: 0.38 },
    { ratio: 1.48, amp: 0.18, wave: 'sq', attack: 0.002, decay: 0.38 },
  ],
  12: [
    {
      ratio: 1,
      amp: 0.42,
      wave: 'saw',
      attack: 0.03,
      hold: 0.18,
      decay: 0.25,
      tremolo: { rate: 7, depth: 0.12 },
    },
    { ratio: 0.5, amp: 0.08, wave: 'sq', attack: 0.03, hold: 0.15, decay: 0.22 },
  ],
  13: [
    { ratio: 1, amp: 0.3, wave: 'sq', attack: 0.002, decay: 0.12 },
    { ratio: 2, amp: 0.08, wave: 'sq', attack: 0.002, decay: 0.07 },
  ],
  14: [
    { ratio: 1, amp: 0.42, wave: 'tri', attack: 0.002, decay: 0.3 },
    { ratio: 1, amp: 0.14, wave: 'saw', attack: 0.002, decay: 0.22 },
  ],
  15: [
    {
      ratio: 1,
      amp: 0.38,
      wave: 'sin',
      attack: 0.002,
      decay: 0.8,
      fm: { ratio: 2, depth: 0.6, decay: 0.35 },
    },
    { ratio: 4, amp: 0.05, wave: 'sin', attack: 0.002, decay: 0.2 },
  ],
  16: trumpetPartials(0.65, 0.18, 0.16),
  17: trumpetPartials(0.85, 0.14, 0.14),
  18: trumpetPartials(0.4, 0.16, 0.2),
  19: trumpetPartials(0.2, 0.18, 0.22),
};

function resolveProfileId(id: number, name: string, soundFile: string): number {
  if (id >= 0 && id <= 19) return id;
  return guessInstrument(`${name} ${soundFile}`.toLowerCase());
}

function noteGains(note: NoteEvent): { gainLeft: number; gainRight: number } | null {
  const amp = clamp(note.velocity / 100, 0, 1) * clamp(note.layerVolume / 100, 0, 1);
  if (amp <= 0.001) return null;
  const pan = clamp(note.panning / 100 - note.layerPanning / 100, -1, 1);
  const angle = ((pan + 1) * Math.PI) / 4;
  return {
    gainLeft: Math.cos(angle) * amp * 0.85,
    gainRight: Math.sin(angle) * amp * 0.85,
  };
}

function addPartials(
  partials: PartialSpec[],
  frequency: number,
  note: NoteEvent,
  buffers: StereoBuffers,
  sampleRate: number,
): void {
  const gains = noteGains(note);
  if (!gains) return;
  const startFrame = Math.max(0, Math.round(note.time * sampleRate));
  if (startFrame >= buffers.left.length) return;

  for (const partial of partials) {
    const attackFrames = Math.max(0, Math.round(partial.attack * sampleRate));
    const holdFrames = Math.max(0, Math.round((partial.hold ?? 0) * sampleRate));
    const decayFrames = Math.max(1, Math.round(partial.decay * sampleRate));
    const totalFrames = attackFrames + holdFrames + decayFrames;
    const length = Math.min(totalFrames, buffers.left.length - startFrame);
    if (length <= 0) continue;

    const phaseInc = (TAU * frequency * partial.ratio) / sampleRate;
    let phase = 0;
    const decayStep = Math.exp(DECAY_K / decayFrames);
    let decayEnv = 1;

    const fm = partial.fm;
    let modPhase = 0;
    let modEnv = fm ? fm.depth : 0;
    const modInc = fm ? (TAU * frequency * partial.ratio * fm.ratio) / sampleRate : 0;
    const modDecayStep = fm
      ? Math.exp(DECAY_K / Math.max(1, Math.round(fm.decay * sampleRate)))
      : 1;

    const vibrato = partial.vibrato;
    let vibratoPhase = 0;
    const vibratoInc = vibrato ? (TAU * vibrato.rate) / sampleRate : 0;

    const tremolo = partial.tremolo;
    let tremoloPhase = 0;
    const tremoloInc = tremolo ? (TAU * tremolo.rate) / sampleRate : 0;

    const leftAmp = partial.amp * gains.gainLeft;
    const rightAmp = partial.amp * gains.gainRight;
    const wave = partial.wave;
    const left = buffers.left;
    const right = buffers.right;

    for (let i = 0; i < length; i += 1) {
      let amplitude: number;
      if (i < attackFrames) {
        amplitude = i / attackFrames;
      } else if (i < attackFrames + holdFrames) {
        amplitude = 1;
      } else {
        amplitude = decayEnv;
        decayEnv *= decayStep;
      }

      let value: number;
      if (fm) {
        value = Math.sin(phase + modEnv * Math.sin(modPhase));
        modEnv *= modDecayStep;
        modPhase += modInc;
      } else {
        let p = phase;
        if (vibrato) {
          p += vibrato.depth * Math.sin(vibratoPhase);
          vibratoPhase += vibratoInc;
        }
        if (wave === 'sin') {
          value = Math.sin(p);
        } else {
          const frac = p / TAU - Math.floor(p / TAU);
          if (wave === 'tri') {
            value = 4 * Math.abs(frac - 0.5) - 1;
          } else if (wave === 'saw') {
            value = 2 * frac - 1;
          } else {
            value = frac < 0.5 ? 1 : -1;
          }
        }
      }

      if (tremolo) {
        value *= 1 + tremolo.depth * Math.sin(tremoloPhase);
        tremoloPhase += tremoloInc;
      }

      const frame = startFrame + i;
      const signal = value * amplitude;
      left[frame] += signal * leftAmp;
      right[frame] += signal * rightAmp;
      phase += phaseInc;
    }
  }
}

function addBassDrum(
  frequency: number,
  note: NoteEvent,
  buffers: StereoBuffers,
  sampleRate: number,
): void {
  const gains = noteGains(note);
  if (!gains) return;
  const startFrame = Math.max(0, Math.round(note.time * sampleRate));
  const totalFrames = Math.round(0.34 * sampleRate);
  const length = Math.min(totalFrames, buffers.left.length - startFrame);
  if (length <= 0) return;

  const base = clamp(frequency * 0.28, 38, 300);
  const attackFrames = Math.max(1, Math.round(0.002 * sampleRate));
  const decayFrames = Math.max(1, Math.round(0.24 * sampleRate));
  const decayStep = Math.exp(DECAY_K / decayFrames);
  let decayEnv = 1;
  const clickFrames = Math.max(1, Math.round(0.04 * sampleRate));
  const clickStep = Math.exp(DECAY_K / clickFrames);
  let clickEnv = 1;
  const sweepStep = Math.exp(-1 / (0.04 * sampleRate));
  let sweep = 1.2;
  let phase = 0;

  for (let i = 0; i < length; i += 1) {
    let amplitude: number;
    if (i < attackFrames) {
      amplitude = i / attackFrames;
    } else {
      amplitude = decayEnv;
      decayEnv *= decayStep;
    }
    let sample = 0.9 * amplitude * Math.sin(phase);
    if (i < clickFrames) {
      sample += 0.25 * clickEnv * (Math.random() * 2 - 1);
      clickEnv *= clickStep;
    }
    const frame = startFrame + i;
    buffers.left[frame] += sample * gains.gainLeft;
    buffers.right[frame] += sample * gains.gainRight;
    phase += (TAU * base * (1 + sweep)) / sampleRate;
    sweep *= sweepStep;
  }
}

function addSnare(
  frequency: number,
  note: NoteEvent,
  buffers: StereoBuffers,
  sampleRate: number,
): void {
  const gains = noteGains(note);
  if (!gains) return;
  const startFrame = Math.max(0, Math.round(note.time * sampleRate));
  const length = Math.min(
    Math.round(0.27 * sampleRate),
    buffers.left.length - startFrame,
  );
  if (length <= 0) return;

  const attackFrames = Math.max(1, Math.round(0.001 * sampleRate));
  const noiseDecay = Math.max(1, Math.round(0.18 * sampleRate));
  const toneDecay = Math.max(1, Math.round(0.12 * sampleRate));
  const noiseStep = Math.exp(DECAY_K / noiseDecay);
  const toneStep = Math.exp(DECAY_K / toneDecay);
  let noiseEnv = 1;
  let toneEnv = 1;
  const toneInc = (TAU * clamp(frequency * 0.5, 120, 600)) / sampleRate;
  let tonePhase = 0;

  for (let i = 0; i < length; i += 1) {
    const a = i < attackFrames ? i / attackFrames : 1;
    let sample = 0.5 * noiseEnv * (Math.random() * 2 - 1) + 0.25 * toneEnv * Math.sin(tonePhase);
    sample *= a;
    const frame = startFrame + i;
    buffers.left[frame] += sample * gains.gainLeft;
    buffers.right[frame] += sample * gains.gainRight;
    noiseEnv *= noiseStep;
    toneEnv *= toneStep;
    tonePhase += toneInc;
  }
}

function addClick(note: NoteEvent, buffers: StereoBuffers, sampleRate: number): void {
  const gains = noteGains(note);
  if (!gains) return;
  const startFrame = Math.max(0, Math.round(note.time * sampleRate));
  const length = Math.min(Math.round(0.08 * sampleRate), buffers.left.length - startFrame);
  if (length <= 0) return;

  const attackFrames = Math.max(1, Math.round(0.001 * sampleRate));
  const decayFrames = Math.max(1, Math.round(0.045 * sampleRate));
  const decayStep = Math.exp(DECAY_K / decayFrames);
  let decayEnv = 1;

  for (let i = 0; i < length; i += 1) {
    let amplitude: number;
    if (i < attackFrames) {
      amplitude = i / attackFrames;
    } else {
      amplitude = decayEnv;
      decayEnv *= decayStep;
    }
    const noise = (Math.random() - Math.random()) * 1.2;
    const sample = 0.35 * amplitude * noise;
    const frame = startFrame + i;
    buffers.left[frame] += sample * gains.gainLeft;
    buffers.right[frame] += sample * gains.gainRight;
  }
}

function renderNote(
  song: ParsedSong,
  note: NoteEvent,
  buffers: StereoBuffers,
  sampleRate: number,
): void {
  const instrument = song.instrumentMap[note.instrument];
  const id = resolveProfileId(
    instrument?.builtIn ? instrument.id : -1,
    instrument?.name ?? '',
    instrument?.soundFile ?? '',
  );
  const frequency = noteFrequency(instrument, note);
  if (id === 2) {
    addBassDrum(frequency, note, buffers, sampleRate);
  } else if (id === 3) {
    addSnare(frequency, note, buffers, sampleRate);
  } else if (id === 4) {
    addClick(note, buffers, sampleRate);
  } else {
    addPartials(PARTIALS[id] ?? PARTIALS[0], frequency, note, buffers, sampleRate);
  }
}

function writeAscii(view: DataView, offset: number, text: string): void {
  for (let i = 0; i < text.length; i += 1) {
    view.setUint8(offset + i, text.charCodeAt(i));
  }
}

/** Encode stereo float channels as a 16-bit PCM WAV file. */
export function encodeWav(
  left: Float32Array,
  right: Float32Array,
  sampleRate: number,
): Blob {
  const frames = Math.min(left.length, right.length);
  const channels = 2;
  const bytesPerSample = 2;
  const blockAlign = channels * bytesPerSample;
  const dataSize = frames * blockAlign;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  writeAscii(view, 0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeAscii(view, 8, 'WAVE');
  writeAscii(view, 12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, channels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true);
  writeAscii(view, 36, 'data');
  view.setUint32(40, dataSize, true);

  let offset = 44;
  for (let i = 0; i < frames; i += 1) {
    const l = Math.max(-1, Math.min(1, left[i]));
    view.setInt16(offset, l < 0 ? l * 0x8000 : l * 0x7fff, true);
    offset += 2;
    const r = Math.max(-1, Math.min(1, right[i]));
    view.setInt16(offset, r < 0 ? r * 0x8000 : r * 0x7fff, true);
    offset += 2;
  }

  return new Blob([buffer], { type: 'audio/wav' });
}

export interface RenderWavOptions {
  sampleRate?: number;
  onProgress?: (progress: number) => void;
}

function yieldToMain(): Promise<void> {
  return new Promise((resolve) => {
    const channel = new MessageChannel();
    channel.port1.onmessage = () => resolve();
    channel.port2.postMessage(null);
  });
}

/**
 * Render a parsed song to a WAV file with a fast per-sample synthesizer.
 * The whole song is rendered in one pass (NBS loop settings are ignored).
 */
export async function renderSongToWav(
  song: ParsedSong,
  options: RenderWavOptions = {},
): Promise<Blob> {
  const sampleRate = options.sampleRate ?? WAV_SAMPLE_RATE;
  const onProgress = options.onProgress;
  const frames = Math.max(1, Math.ceil((song.duration + WAV_TAIL_SECONDS) * sampleRate));
  const buffers: StereoBuffers = {
    left: new Float32Array(frames),
    right: new Float32Array(frames),
  };

  const total = song.notes.length;
  for (let index = 0; index < total; index += 1) {
    renderNote(song, song.notes[index], buffers, sampleRate);
    if ((index & 127) === 127 || index === total - 1) {
      onProgress?.((index + 1) / total);
      await yieldToMain();
    }
  }

  let peak = 0;
  for (let i = 0; i < frames; i += 1) {
    const l = Math.abs(buffers.left[i]);
    const r = Math.abs(buffers.right[i]);
    if (l > peak) peak = l;
    if (r > peak) peak = r;
  }
  if (peak > 0.98) {
    const scale = 0.98 / peak;
    for (let i = 0; i < frames; i += 1) {
      buffers.left[i] *= scale;
      buffers.right[i] *= scale;
    }
  }
  onProgress?.(1);

  return encodeWav(buffers.left, buffers.right, sampleRate);
}
