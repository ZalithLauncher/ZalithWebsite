import { Song, toArrayBuffer } from '@nbsjs/core';

export const AUDIO_TRANSCRIBE_MAX_SECONDS = 180;
export const AUDIO_TRANSCRIBE_MAX_FILE_SIZE = 20 * 1024 * 1024;

const ANALYSIS_RATE = 22050;
const FRAME_SIZE = 2048;
const HOP_SIZE = 512;
const BIN_HZ = ANALYSIS_RATE / FRAME_SIZE;
const HALF_SPECTRUM = FRAME_SIZE / 2;
const MIN_MIDI = 48; // C3 (lower notes are below the reliable resolution of the FFT)
const MAX_MIDI = 96; // C7
const HARMONICS = 8;
const MAX_POLYPHONY = 4;
const MAX_LAYERS = 6;
const BASS_MAX_MIDI = 55; // notes below G3 use the bass instrument
const MIN_BPM = 70;
const MAX_BPM = 180;
const MIN_NOTE_FRAMES = 2;

export type TranscribeErrorCode = 'decode-failed' | 'too-long' | 'no-notes' | 'empty' | 'failed';

export class TranscribeError extends Error {
  readonly code: TranscribeErrorCode;

  constructor(code: TranscribeErrorCode, message: string) {
    super(message);
    this.name = 'TranscribeError';
    this.code = code;
  }
}

export interface TranscribeResult {
  blob: Blob;
  title: string;
  noteCount: number;
  duration: number;
  tempo: number;
  bpm: number;
}

export type TranscribeMode = 'poly' | 'melody';
export type TranscribeSensitivity = 'low' | 'normal' | 'high';

export interface TranscribeOptions {
  title?: string;
  mode?: TranscribeMode;
  sensitivity?: TranscribeSensitivity;
  onProgress?: (progress: number) => void;
}

interface DecodedAudio {
  mono: Float32Array;
  sampleRate: number;
  duration: number;
}

interface Candidate {
  midi: number;
  salience: number;
}

interface ActiveNote {
  midi: number;
  startFrame: number;
  lastFrame: number;
  salienceSum: number;
  count: number;
  average: number;
  missing: number;
}

interface RawNote {
  midi: number;
  startFrame: number;
  endFrame: number;
  average: number;
}

interface QuantizedNote {
  startTick: number;
  endTick: number;
  midi: number;
  velocity: number;
}

interface LayerSpec {
  instrument: number;
  name: string;
  lastEnd: number;
  notes: Array<{ tick: number; key: number; velocity: number }>;
}

interface BeatInfo {
  bpm: number;
  tickSeconds: number;
  phaseSeconds: number;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function yieldToMain(): Promise<void> {
  return new Promise((resolve) => {
    const channel = new MessageChannel();
    channel.port1.onmessage = () => resolve();
    channel.port2.postMessage(null);
  });
}

class FFT {
  private readonly size: number;
  private readonly reverse: Uint32Array;
  private readonly cosTable: Float32Array;
  private readonly sinTable: Float32Array;

  constructor(size: number) {
    this.size = size;
    const levels = Math.round(Math.log2(size));
    this.reverse = new Uint32Array(size);
    for (let i = 0; i < size; i += 1) {
      let value = i;
      let reversed = 0;
      for (let bit = 0; bit < levels; bit += 1) {
        reversed = (reversed << 1) | (value & 1);
        value >>= 1;
      }
      this.reverse[i] = reversed;
    }
    const half = size >> 1;
    this.cosTable = new Float32Array(half);
    this.sinTable = new Float32Array(half);
    for (let i = 0; i < half; i += 1) {
      const angle = (2 * Math.PI * i) / size;
      this.cosTable[i] = Math.cos(angle);
      this.sinTable[i] = Math.sin(angle);
    }
  }

  transform(real: Float32Array, imag: Float32Array): void {
    const n = this.size;
    const reverse = this.reverse;
    for (let i = 0; i < n; i += 1) {
      const j = reverse[i];
      if (j > i) {
        const tr = real[i];
        real[i] = real[j];
        real[j] = tr;
        const ti = imag[i];
        imag[i] = imag[j];
        imag[j] = ti;
      }
    }
    for (let length = 2; length <= n; length <<= 1) {
      const half = length >> 1;
      const step = n / length;
      for (let start = 0; start < n; start += length) {
        for (let j = 0; j < half; j += 1) {
          const k = j * step;
          const wr = this.cosTable[k];
          const wi = -this.sinTable[k];
          const a = start + j;
          const b = a + half;
          const xr = real[b] * wr - imag[b] * wi;
          const xi = real[b] * wi + imag[b] * wr;
          real[b] = real[a] - xr;
          imag[b] = imag[a] - xi;
          real[a] += xr;
          imag[a] += xi;
        }
      }
    }
  }
}

async function decodeToMono(buffer: ArrayBuffer): Promise<DecodedAudio> {
  const OfflineCtor: typeof OfflineAudioContext =
    window.OfflineAudioContext ??
    (window as unknown as { webkitOfflineAudioContext: typeof OfflineAudioContext })
      .webkitOfflineAudioContext;
  const context = new OfflineCtor(1, 1, 44100);
  let audio: AudioBuffer;
  try {
    audio = await context.decodeAudioData(buffer);
  } catch (error) {
    throw new TranscribeError(
      'decode-failed',
      error instanceof Error ? error.message : String(error),
    );
  }

  const channels = audio.numberOfChannels;
  const mono = new Float32Array(audio.length);
  for (let channel = 0; channel < channels; channel += 1) {
    const data = audio.getChannelData(channel);
    for (let i = 0; i < mono.length; i += 1) {
      mono[i] += data[i];
    }
  }
  if (channels > 1) {
    for (let i = 0; i < mono.length; i += 1) {
      mono[i] /= channels;
    }
  }
  return { mono, sampleRate: audio.sampleRate, duration: audio.duration };
}

function resampleForAnalysis(mono: Float32Array, sourceRate: number): Float32Array {
  if (sourceRate === ANALYSIS_RATE) return mono;
  const ratio = sourceRate / ANALYSIS_RATE;
  const length = Math.max(1, Math.floor(mono.length / ratio));
  const output = new Float32Array(length);
  for (let i = 0; i < length; i += 1) {
    const position = i * ratio;
    const index = Math.floor(position);
    const fraction = position - index;
    const a = mono[index] ?? 0;
    const b = mono[index + 1] ?? a;
    output[i] = a + (b - a) * fraction;
  }
  return output;
}

function makeHannWindow(size: number): Float32Array {
  const window = new Float32Array(size);
  for (let i = 0; i < size; i += 1) {
    window[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (size - 1));
  }
  return window;
}

/** Parabolic peak interpolation around a spectral bin. */
function interpolatedPeak(
  magnitude: Float32Array,
  targetBin: number,
): { frequency: number; amplitude: number } | null {
  const center = Math.round(targetBin);
  if (center < 1 || center >= HALF_SPECTRUM - 1) return null;
  let best = center;
  for (let b = center - 1; b <= center + 1; b += 1) {
    if (magnitude[b] > magnitude[best]) best = b;
  }
  if (best <= 0 || best >= HALF_SPECTRUM - 1) return null;
  // The selected bin must be a real local spectral maximum, not a slope point.
  if (magnitude[best] < magnitude[best - 1] || magnitude[best] < magnitude[best + 1]) {
    return null;
  }
  const left = magnitude[best - 1];
  const middle = magnitude[best];
  const right = magnitude[best + 1];
  const denominator = left - 2 * middle + right;
  let delta = Math.abs(denominator) > 1e-9 ? (0.5 * (left - right)) / denominator : 0;
  delta = Math.max(-0.5, Math.min(0.5, delta));
  return { frequency: (best + delta) * BIN_HZ, amplitude: middle };
}

/**
 * Harmonic-sum salience over all candidate pitches. Magnitudes are normalized so
 * a full-scale sine has amplitude 1; returns local maxima (raw candidates).
 */
function detectFrameCandidates(magnitude: Float32Array): Candidate[] {
  const count = MAX_MIDI - MIN_MIDI + 1;
  const salience = new Float32Array(count);
  const fundamental = new Float32Array(count);
  const strongest = new Float32Array(count);

  for (let midi = MIN_MIDI; midi <= MAX_MIDI; midi += 1) {
    const f0 = 440 * 2 ** ((midi - 69) / 12);
    const index = midi - MIN_MIDI;
    const fundamentalPeak = interpolatedPeak(magnitude, f0 / BIN_HZ);
    // The spectral peak near f0 must actually sit at this pitch (within ~0.4 semitone).
    if (
      !fundamentalPeak ||
      Math.abs(fundamentalPeak.frequency - f0) / f0 > 0.024
    ) {
      salience[index] = 0;
      fundamental[index] = 0;
      strongest[index] = 0;
      continue;
    }

    let weighted = 0;
    let weightSum = 0;
    let maxPeak = 0;
    for (let harmonic = 1; harmonic <= HARMONICS; harmonic += 1) {
      const frequency = f0 * harmonic;
      if (frequency >= ANALYSIS_RATE / 2 - BIN_HZ) break;
      let peak = 0;
      if (harmonic === 1) {
        peak = fundamentalPeak.amplitude;
      } else {
        const bin = Math.round(frequency / BIN_HZ);
        for (let b = bin - 1; b <= bin + 1; b += 1) {
          const value = magnitude[b] ?? 0;
          if (value > peak) peak = value;
        }
      }
      if (peak > maxPeak) maxPeak = peak;
      const weight = 1 / harmonic;
      weighted += peak * weight;
      weightSum += weight;
    }
    salience[index] = weightSum > 0 ? weighted / weightSum : 0;
    fundamental[index] = fundamentalPeak.amplitude;
    strongest[index] = maxPeak;
  }

  const candidates: Candidate[] = [];
  for (let index = 0; index < count; index += 1) {
    const value = salience[index];
    if (value < 0.01) continue;
    const left = index > 0 ? salience[index - 1] : -Infinity;
    const right = index < count - 1 ? salience[index + 1] : -Infinity;
    if (value >= left && value > right) {
      // Reject subharmonic ghosts whose fundamental is missing or very weak.
      if (fundamental[index] >= 0.2 * strongest[index]) {
        candidates.push({ midi: index + MIN_MIDI, salience: value });
      }
    }
  }
  return candidates;
}

function selectCandidates(candidates: Candidate[], threshold: number): Candidate[] {
  if (candidates.length === 0) return [];
  const sorted = [...candidates].sort((a, b) => b.salience - a.salience);
  const selected: Candidate[] = [];
  for (const candidate of sorted) {
    if (candidate.salience < threshold) break;
    if (selected.length >= MAX_POLYPHONY) break;
    let isOvertone = false;
    for (const picked of selected) {
      if (candidate.midi <= picked.midi) continue;
      const ratio = 2 ** ((candidate.midi - picked.midi) / 12);
      const nearest = Math.round(ratio);
      if (
        nearest >= 2 &&
        nearest <= 6 &&
        Math.abs(ratio - nearest) < 0.04 &&
        candidate.salience < picked.salience * 0.8
      ) {
        isOvertone = true;
        break;
      }
    }
    if (!isOvertone) selected.push(candidate);
  }
  return selected;
}

function detectOnsets(flux: Float32Array): Uint8Array {
  const flags = new Uint8Array(flux.length);
  if (flux.length < 3) return flags;
  let mean = 0;
  for (let i = 0; i < flux.length; i += 1) mean += flux[i];
  mean /= flux.length;
  let variance = 0;
  for (let i = 0; i < flux.length; i += 1) {
    const d = flux[i] - mean;
    variance += d * d;
  }
  const threshold = mean + 0.7 * Math.sqrt(variance / flux.length);
  let lastOnset = -10;
  for (let i = 1; i < flux.length - 1; i += 1) {
    if (
      flux[i] > threshold &&
      flux[i] >= flux[i - 1] &&
      flux[i] >= flux[i + 1] &&
      i - lastOnset >= 3
    ) {
      flags[i] = 1;
      lastOnset = i;
    }
  }
  return flags;
}

function estimateBeat(
  flux: Float32Array,
  onsets: Uint8Array,
  frameSeconds: number,
): BeatInfo {
  const length = flux.length;
  let mean = 0;
  for (let i = 0; i < length; i += 1) mean += flux[i];
  mean /= Math.max(1, length);
  const centered = new Float32Array(length);
  for (let i = 0; i < length; i += 1) centered[i] = flux[i] - mean;

  const minLag = Math.max(2, Math.round(60 / 260 / frameSeconds));
  const maxLag = Math.min(length - 2, Math.round(60 / 45 / frameSeconds));
  let bestLag = Math.max(minLag, Math.round(60 / 120 / frameSeconds));
  let bestCorrelation = -Infinity;
  for (let lag = minLag; lag <= maxLag; lag += 1) {
    let sum = 0;
    let energyA = 0;
    let energyB = 0;
    for (let i = 0; i + lag < length; i += 1) {
      const a = centered[i];
      const b = centered[i + lag];
      sum += a * b;
      energyA += a * a;
      energyB += b * b;
    }
    const correlation = sum / Math.sqrt(Math.max(1e-9, energyA * energyB));
    if (correlation > bestCorrelation) {
      bestCorrelation = correlation;
      bestLag = lag;
    }
  }

  let bpm = 60 / (bestLag * frameSeconds);
  while (bpm > MAX_BPM) bpm /= 2;
  while (bpm < MIN_BPM) bpm *= 2;
  const tickSeconds = 60 / (bpm * 4);
  const tickFrames = tickSeconds / frameSeconds;

  let sinSum = 0;
  let cosSum = 0;
  for (let i = 0; i < length; i += 1) {
    if (!onsets[i]) continue;
    const weight = Math.max(0, flux[i]);
    const angle = (2 * Math.PI * i) / tickFrames;
    sinSum += weight * Math.sin(angle);
    cosSum += weight * Math.cos(angle);
  }
  let phaseFrames = (Math.atan2(sinSum, cosSum) / (2 * Math.PI)) * tickFrames;
  if (phaseFrames < 0) phaseFrames += tickFrames;

  return { bpm, tickSeconds, phaseSeconds: phaseFrames * frameSeconds };
}

function asciiTitle(raw: string): string {
  const cleaned = raw.trim();
  if (!cleaned) return 'Transcribed song';
  // NBS metadata stores single-byte characters; keep the title ASCII-safe.
  if (/^[\x20-\x7e]+$/.test(cleaned)) return cleaned;
  return 'Transcribed song';
}

/**
 * Transcribe audio into a multi-voice NBS song:
 * STFT harmonic salience -> onset/tempo estimation -> note tracking ->
 * beat-grid quantization -> layer allocation.
 */
export async function transcribeAudioToNbs(
  file: File,
  options: TranscribeOptions = {},
): Promise<TranscribeResult> {
  const onProgress = options.onProgress;
  const mode: TranscribeMode = options.mode ?? 'poly';
  const sensitivity: TranscribeSensitivity = options.sensitivity ?? 'normal';
  const thresholdFactor = sensitivity === 'low' ? 0.34 : sensitivity === 'high' ? 0.14 : 0.22;
  const rawTitle = options.title?.trim() || file.name.replace(/\.[^.]+$/, '') || 'Transcribed song';
  const frameSeconds = HOP_SIZE / ANALYSIS_RATE;

  onProgress?.(0.02);
  const arrayBuffer = await file.arrayBuffer();
  const decoded = await decodeToMono(arrayBuffer);
  if (decoded.duration > AUDIO_TRANSCRIBE_MAX_SECONDS) {
    throw new TranscribeError('too-long', 'Audio is too long');
  }
  if (decoded.duration < 0.1) {
    throw new TranscribeError('empty', 'Audio is empty');
  }

  const samples = resampleForAnalysis(decoded.mono, decoded.sampleRate);
  let totalEnergy = 0;
  for (let i = 0; i < samples.length; i += 1) totalEnergy += samples[i] * samples[i];
  const overallRms = Math.sqrt(totalEnergy / Math.max(1, samples.length));
  const gate = Math.max(0.0015, overallRms * 0.05);

  const frameCount = Math.max(1, Math.ceil((samples.length - FRAME_SIZE) / HOP_SIZE) + 1);
  const window = makeHannWindow(FRAME_SIZE);
  const fft = new FFT(FRAME_SIZE);
  const real = new Float32Array(FRAME_SIZE);
  const imag = new Float32Array(FRAME_SIZE);
  const magnitude = new Float32Array(HALF_SPECTRUM);
  const previousLog = new Float32Array(HALF_SPECTRUM);
  const logMagnitude = new Float32Array(HALF_SPECTRUM);
  const flux = new Float32Array(frameCount);
  const frameCandidates: Candidate[][] = [];
  const scale = 4 / FRAME_SIZE; // full-scale sine has FFT magnitude FRAME_SIZE / 4

  for (let frameIndex = 0; frameIndex < frameCount; frameIndex += 1) {
    const start = frameIndex * HOP_SIZE;
    let energy = 0;
    for (let i = 0; i < FRAME_SIZE; i += 1) {
      const sample = start + i < samples.length ? samples[start + i] : 0;
      energy += sample * sample;
      real[i] = sample * window[i];
      imag[i] = 0;
    }
    fft.transform(real, imag);

    let frameFlux = 0;
    for (let k = 1; k < HALF_SPECTRUM; k += 1) {
      const value = Math.sqrt(real[k] * real[k] + imag[k] * imag[k]) * scale;
      magnitude[k] = value;
      const logValue = Math.log1p(10 * value);
      logMagnitude[k] = logValue;
      const delta = logValue - previousLog[k];
      if (delta > 0) frameFlux += delta;
    }
    flux[frameIndex] = frameFlux;
    previousLog.set(logMagnitude);

    const frameRms = Math.sqrt(energy / FRAME_SIZE);
    frameCandidates.push(frameRms >= gate ? detectFrameCandidates(magnitude) : []);

    if ((frameIndex & 31) === 31) {
      onProgress?.(0.03 + 0.68 * ((frameIndex + 1) / frameCount));
      await yieldToMain();
    }
  }

  const onsets = detectOnsets(flux);
  const beat = estimateBeat(flux, onsets, frameSeconds);

  const maxima = frameCandidates
    .map((list) => list.reduce((max, item) => Math.max(max, item.salience), 0))
    .filter((value) => value > 0)
    .sort((a, b) => a - b);
  const high = maxima.length > 0 ? maxima[Math.floor(maxima.length * 0.9)] : 0.05;
  const threshold = Math.max(0.012, high * thresholdFactor);

  onProgress?.(0.75);

  const active = new Map<number, ActiveNote>();
  const rawNotes: RawNote[] = [];
  let lastMelodyMidi: number | null = null;
  let melodyMiss = 0;
  const finalize = (note: ActiveNote, endFrame: number): void => {
    if (endFrame - note.startFrame + 1 < MIN_NOTE_FRAMES) return;
    rawNotes.push({
      midi: note.midi,
      startFrame: note.startFrame,
      endFrame,
      average: note.salienceSum / Math.max(1, note.count),
    });
  };

  for (let frameIndex = 0; frameIndex < frameCount; frameIndex += 1) {
    const polyCandidates = selectCandidates(frameCandidates[frameIndex], threshold);
    let selected = polyCandidates;
    if (mode === 'melody') {
      const byMidi = [...polyCandidates].sort((a, b) => b.midi - a.midi);
      const reference: number | null = lastMelodyMidi;
      let pick: Candidate | null;
      if (reference === null) {
        pick = byMidi[0] ?? null;
      } else {
        pick = byMidi.find((item) => Math.abs(item.midi - reference) <= 8) ?? null;
      }
      if (pick) {
        lastMelodyMidi = pick.midi;
        melodyMiss = 0;
        selected = [pick];
      } else {
        melodyMiss += 1;
        if (melodyMiss > 10) lastMelodyMidi = null;
        selected = [];
      }
    }
    const present = new Set(selected.map((item) => item.midi));

    for (const [midi, note] of active) {
      if (present.has(midi)) continue;
      note.missing += 1;
      if (note.missing > 2) {
        finalize(note, note.lastFrame);
        active.delete(midi);
      }
    }

    for (const candidate of selected) {
      const existing = active.get(candidate.midi);
      if (!existing) {
        active.set(candidate.midi, {
          midi: candidate.midi,
          startFrame: frameIndex,
          lastFrame: frameIndex,
          salienceSum: candidate.salience,
          count: 1,
          average: candidate.salience,
          missing: 0,
        });
        continue;
      }
      existing.missing = 0;
      const rearticulated =
        onsets[frameIndex] === 1 &&
        frameIndex - existing.startFrame >= 2 &&
        candidate.salience > existing.average * 1.35;
      if (rearticulated) {
        finalize(existing, frameIndex - 1);
        active.set(candidate.midi, {
          midi: candidate.midi,
          startFrame: frameIndex,
          lastFrame: frameIndex,
          salienceSum: candidate.salience,
          count: 1,
          average: candidate.salience,
          missing: 0,
        });
      } else {
        existing.lastFrame = frameIndex;
        existing.salienceSum += candidate.salience;
        existing.count += 1;
        existing.average = existing.salienceSum / existing.count;
      }
    }

    if ((frameIndex & 63) === 63) {
      onProgress?.(0.75 + 0.15 * ((frameIndex + 1) / frameCount));
      await yieldToMain();
    }
  }
  for (const note of active.values()) finalize(note, note.lastFrame);

  if (rawNotes.length === 0) {
    throw new TranscribeError('no-notes', 'No melody detected');
  }

  // Round the tempo to 0.01 ticks/s and quantize note starts/ends to 16th notes.
  const tempo = clamp(Math.round((1 / beat.tickSeconds) * 100) / 100, 0.25, 60);
  const tickSeconds = 1 / tempo;
  const phaseSeconds = beat.phaseSeconds;
  const bpm = tempo * 15;

  let maxAverage = 0;
  for (const note of rawNotes) {
    if (note.average > maxAverage) maxAverage = note.average;
  }

  const quantized: QuantizedNote[] = [];
  for (const note of rawNotes) {
    const startSeconds = note.startFrame * frameSeconds;
    const endSeconds = (note.endFrame + 1) * frameSeconds;
    const startTick = Math.max(0, Math.round((startSeconds - phaseSeconds) / tickSeconds));
    const endTick = Math.max(startTick + 1, Math.round((endSeconds - phaseSeconds) / tickSeconds));
    const velocity = clamp(Math.round(55 + 45 * (note.average / Math.max(1e-6, maxAverage))), 40, 100);
    quantized.push({ startTick, endTick, midi: note.midi, velocity });
  }

  quantized.sort((a, b) => a.startTick - b.startTick || a.midi - b.midi);

  // De-duplicate identical notes and clamp each note to the next note of the same pitch.
  const deduped: QuantizedNote[] = [];
  const lastByPitch = new Map<number, QuantizedNote>();
  for (const note of quantized) {
    const previous = lastByPitch.get(note.midi);
    if (previous && previous.startTick === note.startTick) {
      if (note.velocity > previous.velocity) previous.velocity = note.velocity;
      continue;
    }
    if (previous && previous.endTick > note.startTick) {
      previous.endTick = note.startTick;
    }
    lastByPitch.set(note.midi, note);
    deduped.push(note);
  }

  // Allocate notes to monophonic layers (per instrument) with greedy voice assignment.
  const layers: LayerSpec[] = [];
  const counts = new Map<number, number>();
  for (const note of deduped) {
    const instrument = note.midi < BASS_MAX_MIDI ? 1 : 0;
    let target = layers.find(
      (layer) => layer.instrument === instrument && layer.lastEnd <= note.startTick,
    );
    if (!target) {
      if (layers.length >= MAX_LAYERS) continue;
      const count = (counts.get(instrument) ?? 0) + 1;
      counts.set(instrument, count);
      target = {
        instrument,
        name: `${instrument === 1 ? 'Bass' : 'Harp'} ${count}`,
        lastEnd: 0,
        notes: [],
      };
      layers.push(target);
    }
    target.notes.push({
      tick: note.startTick,
      key: clamp(note.midi - 21, 0, 87),
      velocity: note.velocity,
    });
    target.lastEnd = note.endTick;
  }

  let noteCount = 0;
  let lastTick = 0;
  for (const layer of layers) {
    for (const note of layer.notes) {
      noteCount += 1;
      if (note.tick > lastTick) lastTick = note.tick;
    }
  }
  if (noteCount === 0) {
    throw new TranscribeError('no-notes', 'No notes could be quantized');
  }

  const song = new Song();
  song.version = 6;
  song.name = asciiTitle(rawTitle);
  song.author = 'Zalith Launcher';
  song.description = 'Transcribed from audio by the Zalith Launcher audio-to-NBS tool.';
  song.setTempo(tempo);
  song.timeSignature = 4;
  song.loop.enabled = false;

  for (const layerSpec of layers) {
    const layer = song.layers.create();
    layer.name = layerSpec.name;
    layer.volume = 100;
    layer.stereo = 0;
    for (const note of layerSpec.notes) {
      layer.notes.create(note.tick, layerSpec.instrument, {
        key: note.key,
        velocity: note.velocity,
        panning: 0,
        pitch: 0,
      });
    }
  }

  onProgress?.(0.96);
  // nbs.js uses a resizable ArrayBuffer, which Blob does not accept directly.
  const raw = new Uint8Array(toArrayBuffer(song));
  const copy = new Uint8Array(raw.length);
  copy.set(raw);
  const blob = new Blob([copy.buffer], { type: 'application/octet-stream' });
  onProgress?.(1);

  return {
    blob,
    title: rawTitle,
    noteCount,
    duration: (lastTick + 4) * tickSeconds,
    tempo,
    bpm: Math.round(bpm * 10) / 10,
  };
}
