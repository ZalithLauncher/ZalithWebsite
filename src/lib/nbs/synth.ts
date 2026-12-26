import { noteFrequency } from './parser';
import type { InstrumentInfo, NoteEvent } from './types';

const MIN_GAIN = 0.0001;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

interface ScheduledSource {
  node: AudioScheduledSourceNode;
  stopAt: number;
}

interface VoiceContext {
  sources: ScheduledSource[];
  cleanup: AudioNode[];
}

/**
 * A small Web Audio synthesizer that imitates Minecraft note block instruments.
 * No audio assets are downloaded: every note is generated in real time.
 */
export class NoteBlockSynth {
  readonly ctx: BaseAudioContext;
  private readonly master: GainNode;
  private readonly compressor: DynamicsCompressorNode;
  private readonly noiseBuffer: AudioBuffer;
  private readonly active = new Set<AudioScheduledSourceNode>();
  private volume = 0.7;

  constructor(context?: BaseAudioContext) {
    if (context) {
      this.ctx = context;
    } else {
      const AudioCtor: typeof AudioContext =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtor();
    }

    this.compressor = this.ctx.createDynamicsCompressor();
    this.compressor.threshold.value = -12;
    this.compressor.knee.value = 18;
    this.compressor.ratio.value = 6;
    this.compressor.attack.value = 0.003;
    this.compressor.release.value = 0.18;

    this.master = this.ctx.createGain();
    this.master.gain.value = this.volume;
    this.master.connect(this.compressor);
    this.compressor.connect(this.ctx.destination);

    const length = Math.floor(this.ctx.sampleRate * 1.5);
    this.noiseBuffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
    const data = this.noiseBuffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) {
      data[i] = Math.random() * 2 - 1;
    }
  }

  async resume(): Promise<void> {
    if (this.ctx instanceof AudioContext && this.ctx.state === 'suspended') {
      await this.ctx.resume();
    }
  }

  setVolume(value: number): void {
    this.volume = clamp(value, 0, 1);
    if (this.ctx.state === 'closed') return;
    if (this.ctx instanceof AudioContext) {
      this.master.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.02);
    } else {
      this.master.gain.value = this.volume;
    }
  }

  stopAll(): void {
    for (const source of this.active) {
      try {
        source.stop();
      } catch {
        // The source may have already ended.
      }
    }
    this.active.clear();
  }

  destroy(): void {
    this.stopAll();
    if (this.ctx instanceof AudioContext && this.ctx.state !== 'closed') {
      void this.ctx.close();
    }
  }

  playNote(instrument: InstrumentInfo | undefined, note: NoteEvent, when: number): void {
    if (this.ctx.state === 'closed') return;

    const start = Math.max(when, this.ctx.currentTime);
    const amp = clamp(note.velocity / 100, 0, 1) * clamp(note.layerVolume / 100, 0, 1);
    if (amp <= 0.001) return;

    const pan = clamp(note.panning / 100 - note.layerPanning / 100, -1, 1);
    const panner = this.ctx.createStereoPanner();
    panner.pan.setValueAtTime(pan, start);
    panner.connect(this.master);

    const out = this.ctx.createGain();
    out.gain.setValueAtTime(amp, start);
    out.connect(panner);

    const voice: VoiceContext = { sources: [], cleanup: [out, panner] };
    const frequency = noteFrequency(instrument, note);
    this.renderInstrument(instrument, frequency, start, out, voice);

    if (voice.sources.length === 0) {
      this.disconnectAll(voice.cleanup);
      return;
    }

    let remaining = voice.sources.length;
    for (const { node, stopAt } of voice.sources) {
      this.active.add(node);
      node.onended = () => {
        this.active.delete(node);
        remaining -= 1;
        if (remaining === 0) {
          this.disconnectAll(voice.cleanup);
        }
      };
      try {
        node.start(start);
        node.stop(Math.max(stopAt, start + 0.01));
      } catch {
        // Ignore sources that cannot be started.
      }
    }
  }

  private disconnectAll(nodes: AudioNode[]): void {
    for (const node of nodes) {
      try {
        node.disconnect();
      } catch {
        // Already disconnected.
      }
    }
  }

  private envelope(
    param: AudioParam,
    when: number,
    peak: number,
    attack: number,
    hold: number,
    decay: number,
  ): void {
    const target = Math.max(MIN_GAIN, peak);
    param.setValueAtTime(MIN_GAIN, when);
    param.linearRampToValueAtTime(target, when + attack);
    if (hold > 0) {
      param.setValueAtTime(target, when + attack + hold);
    }
    param.exponentialRampToValueAtTime(MIN_GAIN, when + attack + hold + decay);
  }

  private addOsc(
    voice: VoiceContext,
    type: OscillatorType,
    frequency: number,
    when: number,
    end: number,
    dest: AudioNode,
    gain = 1,
  ): { osc: OscillatorNode; gainNode: GainNode } {
    const osc = this.ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(clamp(frequency, 10, 16000), when);
    const gainNode = this.ctx.createGain();
    gainNode.gain.value = gain;
    osc.connect(gainNode);
    gainNode.connect(dest);
    voice.sources.push({ node: osc, stopAt: end });
    voice.cleanup.push(gainNode);
    return { osc, gainNode };
  }

  private addNoise(
    voice: VoiceContext,
    when: number,
    end: number,
    dest: AudioNode,
    type: BiquadFilterType,
    frequency: number,
    q: number,
    gain = 1,
  ): { gainNode: GainNode } {
    const source = this.ctx.createBufferSource();
    source.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.setValueAtTime(clamp(frequency, 20, 16000), when);
    filter.Q.setValueAtTime(q, when);

    const gainNode = this.ctx.createGain();
    gainNode.gain.value = gain;

    source.connect(filter);
    filter.connect(gainNode);
    gainNode.connect(dest);

    voice.sources.push({ node: source, stopAt: end });
    voice.cleanup.push(filter, gainNode);
    return { gainNode };
  }

  private addFilter(
    voice: VoiceContext,
    dest: AudioNode,
    type: BiquadFilterType,
    frequency: number,
    q = 1,
  ): BiquadFilterNode {
    const filter = this.ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.setValueAtTime(clamp(frequency, 20, 16000), this.ctx.currentTime);
    filter.Q.setValueAtTime(q, this.ctx.currentTime);
    filter.connect(dest);
    voice.cleanup.push(filter);
    return filter;
  }

  private addVibrato(
    voice: VoiceContext,
    osc: OscillatorNode,
    when: number,
    duration: number,
    rate: number,
    depthCents: number,
  ): void {
    const lfo = this.ctx.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.setValueAtTime(rate, when);
    const lfoGain = this.ctx.createGain();
    lfoGain.gain.setValueAtTime(depthCents, when);
    lfo.connect(lfoGain);
    lfoGain.connect(osc.detune);
    voice.sources.push({ node: lfo, stopAt: when + duration });
    voice.cleanup.push(lfoGain);
  }

  private addFm(
    voice: VoiceContext,
    carrier: OscillatorNode,
    carrierFreq: number,
    when: number,
    ratio: number,
    depth: number,
    decay: number,
  ): void {
    const mod = this.ctx.createOscillator();
    mod.type = 'sine';
    mod.frequency.setValueAtTime(carrierFreq * ratio, when);
    const modGain = this.ctx.createGain();
    modGain.gain.setValueAtTime(Math.max(1, depth), when);
    modGain.gain.exponentialRampToValueAtTime(1, when + decay);
    mod.connect(modGain);
    modGain.connect(carrier.frequency);
    voice.sources.push({ node: mod, stopAt: when + decay + 0.05 });
    voice.cleanup.push(modGain);
  }

  private renderInstrument(
    instrument: InstrumentInfo | undefined,
    frequency: number,
    when: number,
    dest: AudioNode,
    voice: VoiceContext,
  ): void {
    if (!instrument) {
      this.renderBuiltIn(0, frequency, when, dest, voice);
      return;
    }
    if (instrument.builtIn) {
      this.renderBuiltIn(instrument.id, frequency, when, dest, voice);
      return;
    }
    const label = `${instrument.name} ${instrument.soundFile}`.toLowerCase();
    this.renderBuiltIn(guessInstrument(label), frequency, when, dest, voice);
  }

  private renderBuiltIn(id: number, freq: number, when: number, dest: AudioNode, voice: VoiceContext): void {
    switch (id) {
      case 0: {
        // Harp / piano
        const a = this.addOsc(voice, 'triangle', freq, when, when + 0.9, dest);
        this.envelope(a.gainNode.gain, when, 0.55, 0.004, 0, 0.75);
        const b = this.addOsc(voice, 'sine', freq * 2, when, when + 0.45, dest);
        this.envelope(b.gainNode.gain, when, 0.12, 0.004, 0, 0.35);
        break;
      }
      case 1: {
        // Double bass
        const filter = this.addFilter(voice, dest, 'lowpass', 650);
        const a = this.addOsc(voice, 'sawtooth', freq, when, when + 0.8, filter);
        this.envelope(a.gainNode.gain, when, 0.42, 0.006, 0, 0.55);
        const b = this.addOsc(voice, 'sine', freq / 2, when, when + 0.6, dest);
        this.envelope(b.gainNode.gain, when, 0.26, 0.006, 0, 0.4);
        break;
      }
      case 2: {
        // Bass drum
        const base = clamp(freq * 0.28, 38, 300);
        const a = this.addOsc(voice, 'sine', base * 2.2, when, when + 0.32, dest);
        a.osc.frequency.exponentialRampToValueAtTime(base, when + 0.11);
        this.envelope(a.gainNode.gain, when, 0.9, 0.002, 0, 0.24);
        const n = this.addNoise(voice, when, when + 0.07, dest, 'lowpass', 900, 0.7);
        this.envelope(n.gainNode.gain, when, 0.25, 0.001, 0, 0.04);
        break;
      }
      case 3: {
        // Snare drum
        const n = this.addNoise(voice, when, when + 0.26, dest, 'bandpass', 1800, 0.9);
        this.envelope(n.gainNode.gain, when, 0.5, 0.001, 0, 0.18);
        const t = this.addOsc(voice, 'triangle', clamp(freq * 0.5, 120, 600), when, when + 0.16, dest);
        this.envelope(t.gainNode.gain, when, 0.25, 0.001, 0, 0.12);
        break;
      }
      case 4: {
        // Click / hat
        const n = this.addNoise(voice, when, when + 0.07, dest, 'highpass', 6500, 0.7);
        this.envelope(n.gainNode.gain, when, 0.35, 0.001, 0, 0.045);
        break;
      }
      case 5: {
        // Guitar
        const filter = this.addFilter(voice, dest, 'lowpass', 2600);
        const a = this.addOsc(voice, 'sawtooth', freq, when, when + 0.75, filter);
        this.envelope(a.gainNode.gain, when, 0.32, 0.003, 0, 0.55);
        const b = this.addOsc(voice, 'triangle', freq * 2, when, when + 0.4, dest);
        this.envelope(b.gainNode.gain, when, 0.1, 0.003, 0, 0.28);
        break;
      }
      case 6: {
        // Flute
        const dur = 0.62;
        const a = this.addOsc(voice, 'sine', freq, when, when + dur + 0.05, dest);
        this.envelope(a.gainNode.gain, when, 0.42, 0.045, 0.2, 0.22);
        const b = this.addOsc(voice, 'triangle', freq * 2, when, when + dur, dest);
        this.envelope(b.gainNode.gain, when, 0.06, 0.05, 0.18, 0.2);
        this.addVibrato(voice, a.osc, when, dur, 5, 7);
        break;
      }
      case 7: {
        // Bell
        const carrier = this.addOsc(voice, 'sine', freq, when, when + 1.3, dest);
        this.envelope(carrier.gainNode.gain, when, 0.4, 0.002, 0, 1.05);
        this.addFm(voice, carrier.osc, freq, when, 2.76, freq * 1.2, 0.7);
        const partial = this.addOsc(voice, 'sine', freq * 2, when, when + 0.6, dest);
        this.envelope(partial.gainNode.gain, when, 0.12, 0.002, 0, 0.45);
        break;
      }
      case 8: {
        // Chime
        const a = this.addOsc(voice, 'sine', freq, when, when + 1.1, dest);
        this.envelope(a.gainNode.gain, when, 0.35, 0.002, 0, 0.9);
        const b = this.addOsc(voice, 'sine', freq * 2.5, when, when + 0.75, dest);
        this.envelope(b.gainNode.gain, when, 0.12, 0.002, 0, 0.55);
        const c = this.addOsc(voice, 'sine', freq * 4.2, when, when + 0.5, dest);
        this.envelope(c.gainNode.gain, when, 0.06, 0.002, 0, 0.35);
        break;
      }
      case 9: {
        // Xylophone
        const a = this.addOsc(voice, 'sine', freq, when, when + 0.34, dest);
        this.envelope(a.gainNode.gain, when, 0.5, 0.002, 0, 0.25);
        const b = this.addOsc(voice, 'sine', freq * 3, when, when + 0.2, dest);
        this.envelope(b.gainNode.gain, when, 0.16, 0.002, 0, 0.12);
        const c = this.addOsc(voice, 'triangle', freq * 2, when, when + 0.24, dest);
        this.envelope(c.gainNode.gain, when, 0.08, 0.002, 0, 0.15);
        break;
      }
      case 10: {
        // Iron xylophone
        const carrier = this.addOsc(voice, 'sine', freq, when, when + 0.6, dest);
        this.envelope(carrier.gainNode.gain, when, 0.35, 0.002, 0, 0.45);
        this.addFm(voice, carrier.osc, freq, when, 3.5, freq * 0.9, 0.28);
        break;
      }
      case 11: {
        // Cow bell
        const filter = this.addFilter(voice, dest, 'bandpass', 1400, 0.8);
        const a = this.addOsc(voice, 'square', freq, when, when + 0.45, filter);
        this.envelope(a.gainNode.gain, when, 0.18, 0.002, 0, 0.38);
        const b = this.addOsc(voice, 'square', freq * 1.48, when, when + 0.45, filter);
        this.envelope(b.gainNode.gain, when, 0.18, 0.002, 0, 0.38);
        break;
      }
      case 12: {
        // Didgeridoo
        const filter = this.addFilter(voice, dest, 'lowpass', 520, 4);
        const a = this.addOsc(voice, 'sawtooth', freq, when, when + 0.55, filter);
        this.envelope(a.gainNode.gain, when, 0.42, 0.03, 0.18, 0.25);
        const b = this.addOsc(voice, 'square', freq / 2, when, when + 0.5, dest);
        this.envelope(b.gainNode.gain, when, 0.08, 0.03, 0.15, 0.22);
        break;
      }
      case 13: {
        // Bit
        const a = this.addOsc(voice, 'square', freq, when, when + 0.16, dest);
        this.envelope(a.gainNode.gain, when, 0.3, 0.002, 0, 0.12);
        const b = this.addOsc(voice, 'square', freq * 2, when, when + 0.1, dest);
        this.envelope(b.gainNode.gain, when, 0.08, 0.002, 0, 0.07);
        break;
      }
      case 14: {
        // Banjo
        const filter = this.addFilter(voice, dest, 'highpass', 380);
        const a = this.addOsc(voice, 'triangle', freq, when, when + 0.42, filter);
        this.envelope(a.gainNode.gain, when, 0.42, 0.002, 0, 0.3);
        const b = this.addOsc(voice, 'sawtooth', freq, when, when + 0.34, filter);
        this.envelope(b.gainNode.gain, when, 0.14, 0.002, 0, 0.22);
        break;
      }
      case 15: {
        // Pling (electric piano)
        const carrier = this.addOsc(voice, 'sine', freq, when, when + 1.0, dest);
        this.envelope(carrier.gainNode.gain, when, 0.38, 0.002, 0, 0.8);
        this.addFm(voice, carrier.osc, freq, when, 2, freq * 0.6, 0.35);
        const partial = this.addOsc(voice, 'sine', freq * 4, when, when + 0.35, dest);
        this.envelope(partial.gainNode.gain, when, 0.05, 0.002, 0, 0.2);
        break;
      }
      case 16:
      case 17:
      case 18:
      case 19: {
        // Trumpets (copper variants)
        const settings: Record<number, { cutoff: number; hold: number; decay: number; detune: number }> = {
          16: { cutoff: 2000, hold: 0.18, decay: 0.16, detune: 0 },
          17: { cutoff: 2800, hold: 0.14, decay: 0.14, detune: 0 },
          18: { cutoff: 1500, hold: 0.16, decay: 0.2, detune: -7 },
          19: { cutoff: 1000, hold: 0.18, decay: 0.22, detune: 7 },
        };
        const cfg = settings[id] ?? settings[16];
        const filter = this.addFilter(voice, dest, 'lowpass', cfg.cutoff, 1.5);
        const a = this.addOsc(voice, 'sawtooth', freq, when, when + 0.7, filter);
        a.osc.detune.setValueAtTime(cfg.detune, when);
        this.envelope(a.gainNode.gain, when, 0.3, 0.035, cfg.hold, cfg.decay);
        const b = this.addOsc(voice, 'triangle', freq, when, when + 0.7, filter);
        this.envelope(b.gainNode.gain, when, 0.12, 0.04, cfg.hold, cfg.decay);
        this.addVibrato(voice, a.osc, when, 0.65, 5, 5);
        break;
      }
      default: {
        const a = this.addOsc(voice, 'triangle', freq, when, when + 0.9, dest);
        this.envelope(a.gainNode.gain, when, 0.5, 0.004, 0, 0.75);
        break;
      }
    }
  }
}

export function guessInstrument(label: string): number {
  const rules: Array<[RegExp, number]> = [
    [/bass.?drum|bdrum|kick/, 2],
    [/snare|sdrum/, 3],
    [/hi.?hat|click/, 4],
    [/bell/, 7],
    [/chime|ice/, 8],
    [/iron/, 10],
    [/xylo|bone/, 9],
    [/cow/, 11],
    [/didg/, 12],
    [/bit|chip/, 13],
    [/banjo/, 14],
    [/pling|glow/, 15],
    [/trumpet|brass/, 16],
    [/flute|whistle/, 6],
    [/guitar/, 5],
    [/bass/, 1],
    [/drum/, 2],
  ];
  for (const [pattern, id] of rules) {
    if (pattern.test(label)) return id;
  }
  return 0;
}
