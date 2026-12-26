import type { NoteBlockSynth } from './synth';
import type { NoteEvent, ParsedSong } from './types';

const LOOKAHEAD_SECONDS = 0.18;
const TICK_INTERVAL_MS = 25;
const END_TAIL_SECONDS = 0.35;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** First index whose note time is greater than or equal to `time`. */
function lowerBound(notes: NoteEvent[], time: number): number {
  let low = 0;
  let high = notes.length;
  while (low < high) {
    const mid = (low + high) >> 1;
    if (notes[mid].time < time) {
      low = mid + 1;
    } else {
      high = mid;
    }
  }
  return low;
}

/**
 * Schedules the notes of a parsed NBS song on a NoteBlockSynth using a
 * short lookahead window, which keeps timing accurate without a worker.
 */
export class NbsPlayer {
  private readonly synth: NoteBlockSynth;
  private readonly song: ParsedSong;
  private readonly notes: NoteEvent[];
  private nextIndex = 0;
  private startCtxTime = 0;
  private pausedPosition = 0;
  private playing = false;
  private loop = false;
  private timer: number | null = null;
  private destroyed = false;
  private endedCallback: (() => void) | null = null;

  constructor(synth: NoteBlockSynth, song: ParsedSong) {
    this.synth = synth;
    this.song = song;
    this.notes = song.notes;
    this.loop = song.loop.enabled;
  }

  get duration(): number {
    return this.song.duration;
  }

  get isPlaying(): boolean {
    return this.playing;
  }

  onEnded(callback: (() => void) | null): void {
    this.endedCallback = callback;
  }

  setLoop(loop: boolean): void {
    this.loop = loop;
  }

  async play(): Promise<void> {
    if (this.playing || this.destroyed) return;
    await this.synth.resume();
    if (this.playing || this.destroyed) return;

    if (this.pausedPosition >= this.song.duration - 0.05) {
      this.pausedPosition = 0;
    }

    this.startCtxTime = this.synth.ctx.currentTime - this.pausedPosition;
    this.nextIndex = lowerBound(this.notes, this.pausedPosition);
    this.playing = true;
    this.tick();
    this.timer = window.setInterval(() => this.tick(), TICK_INTERVAL_MS);
  }

  pause(): void {
    if (!this.playing) return;
    const ctx = this.synth.ctx;
    this.pausedPosition = clamp(ctx.currentTime - this.startCtxTime, 0, this.song.duration);
    this.playing = false;
    this.clearTimer();
    this.synth.stopAll();
  }

  stop(): void {
    this.pause();
    this.pausedPosition = 0;
  }

  seek(seconds: number): void {
    const position = clamp(seconds, 0, this.song.duration);
    if (!this.playing) {
      this.pausedPosition = position;
      return;
    }
    const ctx = this.synth.ctx;
    this.synth.stopAll();
    this.startCtxTime = ctx.currentTime - position;
    this.nextIndex = lowerBound(this.notes, position);
    this.tick();
  }

  getPosition(): number {
    if (!this.playing) return this.pausedPosition;
    return clamp(this.synth.ctx.currentTime - this.startCtxTime, 0, this.song.duration);
  }

  destroy(): void {
    this.playing = false;
    this.clearTimer();
    this.synth.stopAll();
    this.destroyed = true;
    this.endedCallback = null;
  }

  private clearTimer(): void {
    if (this.timer !== null) {
      window.clearInterval(this.timer);
      this.timer = null;
    }
  }

  private loopStartSeconds(): number {
    const start = this.song.loop.startTick * this.song.timePerTick;
    return start > 0 && start < this.song.duration ? start : 0;
  }

  private tick(): void {
    if (!this.playing || this.destroyed) return;
    const ctx = this.synth.ctx;
    const position = ctx.currentTime - this.startCtxTime;
    const horizon = position + LOOKAHEAD_SECONDS;

    while (this.nextIndex < this.notes.length && this.notes[this.nextIndex].time < horizon) {
      const note = this.notes[this.nextIndex];
      this.nextIndex += 1;
      const when = this.startCtxTime + note.time;
      if (when + 0.05 < ctx.currentTime) continue;
      this.synth.playNote(
        this.song.instrumentMap[note.instrument],
        note,
        Math.max(when, ctx.currentTime),
      );
    }

    if (position >= this.song.duration + END_TAIL_SECONDS) {
      if (this.loop) {
        const restart = this.loopStartSeconds();
        this.synth.stopAll();
        this.startCtxTime = ctx.currentTime - restart;
        this.nextIndex = lowerBound(this.notes, restart);
      } else {
        this.finish();
      }
    }
  }

  private finish(): void {
    this.playing = false;
    this.clearTimer();
    this.synth.stopAll();
    this.pausedPosition = 0;
    this.endedCallback?.();
  }
}
