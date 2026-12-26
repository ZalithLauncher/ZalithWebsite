import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Song, toArrayBuffer } from '@nbsjs/core';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const OUT_DIR = path.resolve(__dirname, '../public/nbs');

const TEMPO = 10; // ticks per second
const TICKS_PER_BEAT = 4; // 4/4 time at 10 tps => 150 BPM

type Melody = Array<[number | null, number]>;
type ChordName = 'C' | 'G' | 'F' | 'Am';

interface NoteSpec {
  beat: number;
  key: number;
}

const CHORDS: Record<ChordName, { bass: number; fifth: number; arp: [number, number, number, number] }> = {
  C: { bass: 15, fifth: 22, arp: [39, 46, 51, 43] },
  G: { bass: 22, fifth: 29, arp: [41, 46, 50, 53] },
  F: { bass: 21, fifth: 27, arp: [39, 44, 48, 51] },
  Am: { bass: 24, fifth: 31, arp: [36, 43, 48, 39] },
};

function melodyToNotes(startBeat: number, melody: Melody): NoteSpec[] {
  const notes: NoteSpec[] = [];
  let beat = startBeat;
  for (const [key, length] of melody) {
    if (key !== null) {
      notes.push({ beat, key });
    }
    beat += length;
  }
  return notes;
}

function buildAccompaniment(startBeat: number, chords: ChordName[]): { bass: NoteSpec[]; arp: NoteSpec[] } {
  const bass: NoteSpec[] = [];
  const arp: NoteSpec[] = [];
  chords.forEach((name, bar) => {
    const chord = CHORDS[name];
    const barBeat = startBeat + bar * 4;
    bass.push({ beat: barBeat, key: chord.bass });
    bass.push({ beat: barBeat + 2, key: chord.fifth });
    chord.arp.forEach((key, step) => {
      arp.push({ beat: barBeat + step, key });
    });
  });
  return { bass, arp };
}

function makeSong(options: {
  file: string;
  title: string;
  originalAuthor: string;
  description: string;
  melody: NoteSpec[];
  chords: ChordName[];
  melodyInstrument: number;
  melodyVolume?: number;
  double?: { instrument: number; volume: number; panning?: number };
  hat?: boolean;
  totalBeats: number;
}): void {
  const song = new Song();
  song.version = 6;
  song.name = options.title;
  song.author = 'Zalith Launcher';
  song.originalAuthor = options.originalAuthor;
  song.description = options.description;
  song.setTempo(TEMPO);
  song.timeSignature = 4;
  song.loop.enabled = false;

  const { bass, arp } = buildAccompaniment(0, options.chords);

  const melodyLayer = song.layers.create();
  melodyLayer.name = 'Melody';
  melodyLayer.volume = options.melodyVolume ?? 95;
  melodyLayer.stereo = 8;
  for (const note of options.melody) {
    melodyLayer.notes.create(Math.round(note.beat * TICKS_PER_BEAT), options.melodyInstrument, {
      key: note.key,
      velocity: 100,
      panning: 0,
      pitch: 0,
    });
  }

  if (options.double) {
    const doubleLayer = song.layers.create();
    doubleLayer.name = 'Melody Double';
    doubleLayer.volume = options.double.volume;
    doubleLayer.stereo = options.double.panning ?? 0;
    for (const note of options.melody) {
      doubleLayer.notes.create(Math.round(note.beat * TICKS_PER_BEAT), options.double.instrument, {
        key: note.key,
        velocity: 100,
        panning: 0,
        pitch: 0,
      });
    }
  }

  const bassLayer = song.layers.create();
  bassLayer.name = 'Bass';
  bassLayer.volume = 85;
  for (const note of bass) {
    bassLayer.notes.create(Math.round(note.beat * TICKS_PER_BEAT), 1, {
      key: note.key,
      velocity: 100,
      panning: 0,
      pitch: 0,
    });
  }

  const arpLayer = song.layers.create();
  arpLayer.name = 'Arpeggio';
  arpLayer.volume = 38;
  arpLayer.stereo = -18;
  for (const note of arp) {
    arpLayer.notes.create(Math.round(note.beat * TICKS_PER_BEAT), 0, {
      key: note.key,
      velocity: 100,
      panning: 0,
      pitch: 0,
    });
  }

  if (options.hat) {
    const hatLayer = song.layers.create();
    hatLayer.name = 'Sleigh Bells';
    hatLayer.volume = 22;
    const bars = Math.round(options.totalBeats / 4);
    for (let bar = 0; bar < bars; bar += 1) {
      for (const offset of [0.5, 1.5, 2.5, 3.5]) {
        const beat = bar * 4 + offset;
        if (beat >= options.totalBeats) continue;
        hatLayer.notes.create(Math.round(beat * TICKS_PER_BEAT), 4, {
          key: 45,
          velocity: 100,
          panning: 0,
          pitch: 0,
        });
      }
    }
  }

  const buffer = toArrayBuffer(song);
  const outPath = path.join(OUT_DIR, options.file);
  fs.writeFileSync(outPath, Buffer.from(buffer));
  console.log(`${options.file}: ${song.getLength()} ticks, ${(song.getDuration() / 1000).toFixed(1)}s, ${song.layers.getTotal()} layers`);
}

fs.mkdirSync(OUT_DIR, { recursive: true });

// Ode to Joy (Beethoven) — A A B A
const ODE_A: Melody = [
  [43, 1], [43, 1], [44, 1], [46, 1],
  [46, 1], [44, 1], [43, 1], [41, 1],
  [39, 1], [39, 1], [41, 1], [43, 1],
  [43, 1.5], [41, 0.5], [41, 2],
];
const ODE_A2: Melody = [
  [43, 1], [43, 1], [44, 1], [46, 1],
  [46, 1], [44, 1], [43, 1], [41, 1],
  [39, 1], [39, 1], [41, 1], [43, 1],
  [41, 1.5], [39, 0.5], [39, 2],
];
const ODE_B: Melody = [
  [41, 1], [41, 1], [43, 1], [39, 1],
  [41, 1], [43, 0.5], [44, 0.5], [43, 1], [39, 1],
  [41, 1], [43, 0.5], [44, 0.5], [43, 1], [41, 1],
  [39, 1], [41, 1], [34, 2],
];
const odeMelody = [
  ...melodyToNotes(0, ODE_A),
  ...melodyToNotes(16, ODE_A2),
  ...melodyToNotes(32, ODE_B),
  ...melodyToNotes(48, ODE_A2),
];
const ODE_A1_CHORDS: ChordName[] = ['C', 'G', 'C', 'G'];
const ODE_A2_CHORDS: ChordName[] = ['C', 'G', 'C', 'C'];
const odeChords: ChordName[] = [
  ...ODE_A1_CHORDS,
  ...ODE_A2_CHORDS,
  'C', 'F', 'G', 'G',
  ...ODE_A2_CHORDS,
];
makeSong({
  file: 'ode-to-joy.nbs',
  title: 'Ode to Joy',
  originalAuthor: 'Ludwig van Beethoven',
  description: 'Public-domain melody arranged for note blocks. Demo track for the Zalith Launcher website.',
  melody: odeMelody,
  chords: odeChords,
  melodyInstrument: 0,
  double: { instrument: 7, volume: 18, panning: 20 },
  totalBeats: 64,
});

// Twinkle Twinkle Little Star (traditional)
const TWINKLE: Melody = [
  [39, 1], [39, 1], [46, 1], [46, 1], [48, 1], [48, 1], [46, 2],
  [44, 1], [44, 1], [43, 1], [43, 1], [41, 1], [41, 1], [39, 2],
  [46, 1], [46, 1], [44, 1], [44, 1], [43, 1], [43, 1], [41, 2],
  [46, 1], [46, 1], [44, 1], [44, 1], [43, 1], [43, 1], [41, 2],
  [39, 1], [39, 1], [46, 1], [46, 1], [48, 1], [48, 1], [46, 2],
  [44, 1], [44, 1], [43, 1], [43, 1], [41, 1], [41, 1], [39, 2],
];
const twinkleChords: ChordName[] = ['C', 'C', 'F', 'C', 'G', 'G', 'G', 'G', 'C', 'C', 'F', 'C'];
makeSong({
  file: 'twinkle-twinkle.nbs',
  title: 'Twinkle Twinkle Little Star',
  originalAuthor: 'Traditional',
  description: 'Public-domain melody arranged for note blocks. Demo track for the Zalith Launcher website.',
  melody: melodyToNotes(0, TWINKLE),
  chords: twinkleChords,
  melodyInstrument: 6,
  double: { instrument: 7, volume: 20, panning: -18 },
  totalBeats: 48,
});

// Jingle Bells (chorus, James Lord Pierpont)
const JINGLE_FIRST: Melody = [
  [43, 1], [43, 1], [43, 1], [null, 1],
  [43, 1], [43, 1], [43, 1], [null, 1],
  [43, 1], [46, 1], [51, 1], [53, 1],
  [55, 3], [null, 1],
  [56, 1], [56, 1], [56, 1], [56, 1],
  [56, 1], [55, 1], [55, 1], [55, 1],
  [55, 1], [53, 1], [53, 1], [55, 1],
  [53, 1], [46, 2], [null, 1],
];
const JINGLE_LAST: Melody = [
  [43, 1], [43, 1], [43, 1], [null, 1],
  [43, 1], [43, 1], [43, 1], [null, 1],
  [43, 1], [46, 1], [51, 1], [53, 1],
  [55, 3], [null, 1],
  [56, 1], [56, 1], [56, 1], [56, 1],
  [56, 1], [55, 1], [55, 1], [55, 1],
  [58, 1], [58, 1], [56, 1], [53, 1],
  [51, 3], [null, 1],
];
const jingleChords: ChordName[] = [
  'C', 'C', 'C', 'C',
  'F', 'C', 'C', 'G',
  'C', 'C', 'C', 'C',
  'F', 'C', 'G', 'C',
];
makeSong({
  file: 'jingle-bells.nbs',
  title: 'Jingle Bells',
  originalAuthor: 'James Lord Pierpont',
  description: 'Public-domain melody arranged for note blocks. Demo track for the Zalith Launcher website.',
  melody: [...melodyToNotes(0, JINGLE_FIRST), ...melodyToNotes(32, JINGLE_LAST)],
  chords: jingleChords,
  melodyInstrument: 7,
  double: { instrument: 0, volume: 26, panning: 18 },
  hat: true,
  totalBeats: 64,
});
