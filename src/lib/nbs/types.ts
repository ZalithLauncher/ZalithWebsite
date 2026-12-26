export interface InstrumentInfo {
  id: number;
  name: string;
  soundFile: string;
  key: number;
  builtIn: boolean;
}

export interface NoteEvent {
  /** Seconds from the start of the song. */
  time: number;
  /** NBS key (0-87, where 45 is F#4). */
  key: number;
  /** Instrument id. */
  instrument: number;
  /** 0-100 */
  velocity: number;
  /** Note panning, -100 (left) to 100 (right). */
  panning: number;
  /** Layer stereo, -100 (right) to 100 (left) according to the NBS spec. */
  layerPanning: number;
  /** Layer volume, 0-100. */
  layerVolume: number;
  /** Fine pitch in cents. */
  pitch: number;
  /** Index of the source layer (used to derive note lengths for MIDI export). */
  layer: number;
}

export interface SongLoop {
  enabled: boolean;
  startTick: number;
  totalLoops: number;
}

export interface ParsedSong {
  title: string;
  author: string;
  originalAuthor: string;
  description: string;
  /** Total duration in seconds. */
  duration: number;
  /** Ticks per second. */
  tempo: number;
  /** Seconds per tick. */
  timePerTick: number;
  lengthTicks: number;
  /** Beats per measure (NBS time signature numerator, 2-8). */
  timeSignature: number;
  loop: SongLoop;
  noteCount: number;
  layerCount: number;
  minKey: number;
  maxKey: number;
  instruments: InstrumentInfo[];
  instrumentMap: Record<number, InstrumentInfo>;
  notes: NoteEvent[];
}
