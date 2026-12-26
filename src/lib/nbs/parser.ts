import { fromArrayBuffer, Instrument } from '@nbsjs/core';
import type { Song } from '@nbsjs/core';
import type { InstrumentInfo, NoteEvent, ParsedSong } from './types';

/**
 * Parse an OpenNBS (.nbs) file into a flat, playback-friendly song model.
 */
export function parseNbs(buffer: ArrayBuffer, fallbackTitle = 'Untitled'): ParsedSong {
  let song: Song;
  try {
    song = fromArrayBuffer(buffer);
  } catch (error) {
    throw new Error(error instanceof Error ? error.message : String(error), { cause: error });
  }

  if (!song || !song.layers || !song.instruments) {
    throw new Error('Not a valid NBS file');
  }

  const instruments: InstrumentInfo[] = [];
  const instrumentMap: Record<number, InstrumentInfo> = {};

  for (const [id, instrument] of song.instruments) {
    const info: InstrumentInfo = {
      id,
      name: instrument.name ?? '',
      soundFile: instrument.soundFile ?? '',
      key: instrument.key ?? 45,
      builtIn: Boolean(Instrument.builtIn[id]),
    };
    instruments.push(info);
    instrumentMap[id] = info;
  }

  const timePerTick = song.getTimePerTick() / 1000;
  const hasSolo = song.hasSolo();
  const notes: NoteEvent[] = [];
  let minKey = Number.POSITIVE_INFINITY;
  let maxKey = Number.NEGATIVE_INFINITY;

  let layerIndex = 0;
  for (const layer of song.layers.all) {
    const currentLayer = layerIndex;
    layerIndex += 1;
    if (hasSolo && !layer.isSolo) continue;

    const layerVolume = layer.volume ?? 100;
    const layerPanning = layer.stereo ?? 0;

    for (const [tick, note] of layer.notes) {
      const key = note.key ?? 45;
      notes.push({
        time: tick * timePerTick,
        key,
        instrument: note.instrument,
        velocity: note.velocity ?? 100,
        panning: note.panning ?? 0,
        layerPanning,
        layerVolume,
        pitch: note.pitch ?? 0,
        layer: currentLayer,
      });
      if (key < minKey) minKey = key;
      if (key > maxKey) maxKey = key;
    }
  }

  notes.sort((a, b) => a.time - b.time);

  const lastNoteTime = notes.length > 0 ? notes[notes.length - 1].time : 0;
  const duration = Math.max(song.getDuration() / 1000, lastNoteTime + 0.15, 0.25);
  const loop = song.loop ?? { enabled: false, startTick: 0, totalLoops: 0 };

  return {
    title: (song.name ?? '').trim() || fallbackTitle,
    author: (song.author ?? '').trim(),
    originalAuthor: (song.originalAuthor ?? '').trim(),
    description: (song.description ?? '').trim(),
    duration,
    tempo: song.getTempo(),
    timePerTick,
    lengthTicks: song.getLength(),
    timeSignature: song.timeSignature || 4,
    loop: {
      enabled: Boolean(loop.enabled),
      startTick: loop.startTick ?? 0,
      totalLoops: loop.totalLoops ?? 0,
    },
    noteCount: notes.length,
    layerCount: song.layers.getTotal(),
    minKey: Number.isFinite(minKey) ? minKey : 45,
    maxKey: Number.isFinite(maxKey) ? maxKey : 57,
    instruments,
    instrumentMap,
    notes,
  };
}

/**
 * Convert an NBS note into a frequency in Hz.
 * Key 45 (F#4) is the reference pitch, matching Minecraft's default note block.
 */
export function noteFrequency(
  instrument: InstrumentInfo | undefined,
  note: Pick<NoteEvent, 'key' | 'pitch'>,
): number {
  const keyOffset = (instrument?.key ?? 45) - 45;
  const effectiveKey = note.key + keyOffset + (note.pitch ?? 0) / 100;
  const frequency = 440 * Math.pow(2, (effectiveKey - 48) / 12);
  return Math.min(16000, Math.max(20, frequency));
}
