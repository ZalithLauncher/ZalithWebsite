import type { NoteEvent, ParsedSong } from './types';

const PPQ = 480;
const NBS_TICKS_PER_QUARTER = 4;
const MIDI_TICKS_PER_NBS_TICK = PPQ / NBS_TICKS_PER_QUARTER;
const DRUM_CHANNEL = 9;

/** NBS percussion instruments mapped to General MIDI percussion keys. */
const DRUM_MAP: Record<number, number> = {
  2: 36, // Bass Drum -> Bass Drum 1
  3: 38, // Snare Drum -> Acoustic Snare
  4: 42, // Click -> Closed Hi-Hat
  11: 56, // Cow Bell -> Cowbell
};

/** NBS instrument id -> General MIDI program number. */
const PROGRAM_MAP: Record<number, number> = {
  0: 0, // Harp -> Acoustic Grand Piano
  1: 32, // Double Bass -> Acoustic Bass
  5: 24, // Guitar -> Acoustic Guitar (nylon)
  6: 73, // Flute -> Flute
  7: 14, // Bell -> Tubular Bells
  8: 9, // Chime -> Glockenspiel
  9: 13, // Xylophone -> Xylophone
  10: 12, // Iron Xylophone -> Marimba
  12: 58, // Didgeridoo -> Tuba
  13: 80, // Bit -> Lead 1 (square)
  14: 105, // Banjo -> Banjo
  15: 4, // Pling -> Electric Piano 1
  16: 56, // Trumpet -> Trumpet
  17: 56,
  18: 56,
  19: 56,
};

interface TimedNote extends NoteEvent {
  tick: number;
  durationTicks: number;
}

interface MidiEvent {
  tick: number;
  order: number;
  bytes: number[];
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function encodeVarLen(value: number): number[] {
  let v = Math.max(0, Math.floor(value));
  const bytes = [v & 0x7f];
  v >>= 7;
  while (v > 0) {
    bytes.unshift((v & 0x7f) | 0x80);
    v >>= 7;
  }
  return bytes;
}

function ascii(text: string): number[] {
  return Array.from(text, (char) => char.charCodeAt(0));
}

function be16(value: number): number[] {
  return [(value >> 8) & 0xff, value & 0xff];
}

function be32(value: number): number[] {
  return [(value >> 24) & 0xff, (value >> 16) & 0xff, (value >> 8) & 0xff, value & 0xff];
}

function metaText(type: number, text: string): number[] {
  const bytes = Array.from(new TextEncoder().encode(text));
  return [0xff, type, ...encodeVarLen(bytes.length), ...bytes];
}

function buildTrack(events: MidiEvent[], startBytes: number[]): number[] {
  const data: number[] = [...startBytes];
  let lastTick = 0;
  for (const event of events) {
    data.push(...encodeVarLen(event.tick - lastTick), ...event.bytes);
    lastTick = event.tick;
  }
  data.push(0x00, 0xff, 0x2f, 0x00);
  return data;
}

function chunk(id: string, data: number[]): number[] {
  return [...ascii(id), ...be32(data.length), ...data];
}

/**
 * Convert a parsed NBS song to a Standard MIDI File (format 1).
 * Each melodic instrument gets its own channel; percussion uses channel 10.
 */
export function songToMidi(song: ParsedSong): Uint8Array<ArrayBuffer> {
  const usedInstruments = new Set(song.notes.map((note) => note.instrument));
  const channelMap = new Map<number, number>();
  const usedChannels = new Set<number>();

  for (const instrument of song.instruments) {
    if (!usedInstruments.has(instrument.id)) continue;
    if (instrument.id in DRUM_MAP) {
      channelMap.set(instrument.id, DRUM_CHANNEL);
      continue;
    }
    let channel = 0;
    while (channel < 16 && (channel === DRUM_CHANNEL || usedChannels.has(channel))) {
      channel += 1;
    }
    if (channel >= 16) channel = 0;
    usedChannels.add(channel);
    channelMap.set(instrument.id, channel);
  }

  const notes: TimedNote[] = song.notes.map((note) => ({
    ...note,
    tick: Math.round(note.time / song.timePerTick),
    durationTicks: 4,
  }));

  const lastByLayer = new Map<number, TimedNote>();
  for (const note of notes) {
    const previous = lastByLayer.get(note.layer);
    if (previous) {
      previous.durationTicks = clamp(note.tick - previous.tick, 1, 16);
    }
    lastByLayer.set(note.layer, note);
  }

  const events: MidiEvent[] = [];
  for (const [instrumentId, channel] of channelMap) {
    if (channel === DRUM_CHANNEL) continue;
    const program = PROGRAM_MAP[instrumentId] ?? 0;
    events.push({ tick: 0, order: 0, bytes: [0xc0 | channel, program] });
  }

  for (const note of notes) {
    const instrument = song.instrumentMap[note.instrument];
    const channel = channelMap.get(note.instrument) ?? 0;
    const isDrum = channel === DRUM_CHANNEL;
    let key: number;
    if (isDrum) {
      key = DRUM_MAP[note.instrument] ?? 36;
    } else {
      const keyOffset = (instrument?.key ?? 45) - 45;
      key = Math.round(note.key + keyOffset + note.pitch / 100) + 21;
    }
    key = clamp(key, 0, 127);
    const velocity = clamp(
      Math.round((note.velocity / 100) * (note.layerVolume / 100) * 127),
      1,
      127,
    );
    const start = note.tick * MIDI_TICKS_PER_NBS_TICK;
    const lengthTicks = isDrum ? 1 : Math.max(1, note.durationTicks);
    const end = start + lengthTicks * MIDI_TICKS_PER_NBS_TICK;
    events.push({ tick: start, order: 2, bytes: [0x90 | channel, key, velocity] });
    events.push({ tick: end, order: 1, bytes: [0x80 | channel, key, 0] });
  }

  events.sort((a, b) => a.tick - b.tick || a.order - b.order);

  const tempo = Math.max(0.25, song.tempo);
  const microsecondsPerQuarter = clamp(
    Math.round(60_000_000 / (tempo * 15)),
    1,
    0xffffff,
  );
  const beatsPerMeasure = clamp(Math.round(song.timeSignature || 4), 1, 32);

  const tempoEvents: MidiEvent[] = [
    { tick: 0, order: 0, bytes: metaText(0x03, song.title) },
    ...(song.author ? [{ tick: 0, order: 0, bytes: metaText(0x02, song.author) }] : []),
    {
      tick: 0,
      order: 0,
      bytes: [
        0xff,
        0x51,
        0x03,
        (microsecondsPerQuarter >> 16) & 0xff,
        (microsecondsPerQuarter >> 8) & 0xff,
        microsecondsPerQuarter & 0xff,
      ],
    },
    {
      tick: 0,
      order: 0,
      bytes: [0xff, 0x58, 0x04, beatsPerMeasure, 2, 24, 8],
    },
  ];

  const header = [
    ...ascii('MThd'),
    ...be32(6),
    ...be16(1),
    ...be16(2),
    ...be16(PPQ),
  ];

  const bytes = [
    ...header,
    ...chunk('MTrk', buildTrack(tempoEvents, [])),
    ...chunk('MTrk', buildTrack(events, [])),
  ];

  return new Uint8Array(bytes);
}
