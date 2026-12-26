import { useCallback, useEffect, useRef, useState } from 'react';
import type { ChangeEvent, DragEvent } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AlertCircle,
  ListMusic,
  Loader2,
  Pause,
  Play,
  Repeat,
  SkipBack,
  SkipForward,
  Upload,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { NoteBlockSynth } from '../../lib/nbs/synth';
import { NbsPlayer } from '../../lib/nbs/player';
import { parseNbs } from '../../lib/nbs/parser';
import type { ParsedSong } from '../../lib/nbs/types';
import NbsVisualizer from './NbsVisualizer';

interface Track {
  id: string;
  source: 'builtin' | 'local';
  fileName: string;
  song: ParsedSong;
}

const BUILTIN_TRACKS = [
  { file: '/nbs/ode-to-joy.nbs', fallbackTitle: 'Ode to Joy' },
  { file: '/nbs/twinkle-twinkle.nbs', fallbackTitle: 'Twinkle Twinkle Little Star' },
  { file: '/nbs/jingle-bells.nbs', fallbackTitle: 'Jingle Bells' },
  { file: '/nbs/njalla.nbs', fallbackTitle: 'Njalla' },
  { file: '/nbs/shibboleth.nbs', fallbackTitle: 'Shibboleth' },
] as const;

const MAX_FILE_SIZE = 10 * 1024 * 1024;

const formatTime = (seconds: number): string => {
  const safe = Number.isFinite(seconds) && seconds > 0 ? seconds : 0;
  const total = Math.floor(safe);
  const minutes = Math.floor(total / 60);
  const secs = total % 60;
  return `${minutes}:${secs.toString().padStart(2, '0')}`;
};

const EqualizerBars = () => (
  <span className="flex items-end gap-[2px] h-3" aria-hidden="true">
    <span className="eq-bar w-[3px] rounded-full bg-current" />
    <span className="eq-bar eq-bar-2 w-[3px] rounded-full bg-current" />
    <span className="eq-bar eq-bar-3 w-[3px] rounded-full bg-current" />
  </span>
);

const MusicPlayer = () => {
  const { t } = useTranslation();

  const [tracks, setTracks] = useState<Track[]>([]);
  const [currentId, setCurrentId] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [position, setPosition] = useState(0);
  const [volume, setVolume] = useState(0.7);
  const [muted, setMuted] = useState(false);
  const [loop, setLoop] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [reloadToken, setReloadToken] = useState(0);
  const [importError, setImportError] = useState<string | null>(null);
  const [isImporting, setIsImporting] = useState(false);
  const [isDragging, setIsDragging] = useState(false);

  const synthRef = useRef<NoteBlockSynth | null>(null);
  const playerRef = useRef<NbsPlayer | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const selectedOnceRef = useRef(false);

  const currentTrack = tracks.find((track) => track.id === currentId) ?? null;

  const ensureSynth = useCallback(() => {
    if (!synthRef.current) {
      synthRef.current = new NoteBlockSynth();
      synthRef.current.setVolume(muted ? 0 : volume);
    }
    return synthRef.current;
  }, [muted, volume]);

  const createPlayer = useCallback(
    (track: Track) => {
      const synth = ensureSynth();
      playerRef.current?.destroy();
      const player = new NbsPlayer(synth, track.song);
      player.onEnded(() => {
        if (playerRef.current !== player) return;
        setIsPlaying(false);
        setPosition(0);
      });
      playerRef.current = player;
      return player;
    },
    [ensureSynth],
  );

  const playTrack = useCallback(
    async (track: Track) => {
      const player = createPlayer(track);
      setCurrentId(track.id);
      const shouldLoop = track.song.loop.enabled;
      player.setLoop(shouldLoop);
      setLoop(shouldLoop);
      setPosition(0);
      setIsPlaying(false);
      try {
        await player.play();
        if (playerRef.current === player) setIsPlaying(true);
      } catch (error) {
        console.error('NBS playback failed', error);
      }
    },
    [createPlayer],
  );

  const handlePlayPause = useCallback(async () => {
    if (!currentTrack) return;
    const player = playerRef.current;
    if (!player) {
      await playTrack(currentTrack);
      return;
    }
    if (player.isPlaying) {
      player.pause();
      setIsPlaying(false);
      setPosition(player.getPosition());
      return;
    }
    try {
      await player.play();
      if (playerRef.current === player) setIsPlaying(true);
    } catch (error) {
      console.error('NBS playback failed', error);
    }
  }, [currentTrack, playTrack]);

  const handleSelectTrack = useCallback(
    (track: Track) => {
      if (track.id === currentId && playerRef.current) {
        void handlePlayPause();
      } else {
        void playTrack(track);
      }
    },
    [currentId, handlePlayPause, playTrack],
  );

  const handleStep = useCallback(
    (delta: number) => {
      if (tracks.length === 0) return;
      const index = currentTrack ? tracks.findIndex((track) => track.id === currentTrack.id) : 0;
      const nextIndex = (index + delta + tracks.length) % tracks.length;
      void playTrack(tracks[nextIndex]);
    },
    [currentTrack, playTrack, tracks],
  );

  const handleSeek = useCallback(
    (value: number) => {
      let player = playerRef.current;
      if (!player && currentTrack) {
        player = createPlayer(currentTrack);
        const shouldLoop = currentTrack.song.loop.enabled;
        player.setLoop(shouldLoop);
        setLoop(shouldLoop);
      }
      if (player) {
        player.seek(value);
      }
      setPosition(value);
    },
    [createPlayer, currentTrack],
  );

  const handleToggleLoop = useCallback(() => {
    const next = !loop;
    setLoop(next);
    playerRef.current?.setLoop(next);
  }, [loop]);

  const handleVolumeChange = useCallback(
    (value: number) => {
      setVolume(value);
      if (value > 0 && muted) setMuted(false);
      synthRef.current?.setVolume(value);
    },
    [muted],
  );

  const handleToggleMute = useCallback(() => {
    const next = !muted;
    setMuted(next);
    synthRef.current?.setVolume(next ? 0 : volume);
  }, [muted, volume]);

  const importFiles = useCallback(
    async (files: File[]) => {
      if (files.length === 0) return;
      setImportError(null);
      setIsImporting(true);
      const imported: Track[] = [];
      for (const file of files) {
        if (!/\.nbs$/i.test(file.name)) {
          setImportError(t('music.invalidFile', { name: file.name }));
          continue;
        }
        if (file.size > MAX_FILE_SIZE) {
          setImportError(
            t('music.fileTooLarge', {
              name: file.name,
              size: Math.round(MAX_FILE_SIZE / (1024 * 1024)),
            }),
          );
          continue;
        }
        try {
          const buffer = await file.arrayBuffer();
          const fallbackTitle = file.name.replace(/\.nbs$/i, '');
          const song = parseNbs(buffer, fallbackTitle);
          imported.push({
            id: `local-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
            source: 'local',
            fileName: file.name,
            song,
          });
        } catch (error) {
          console.error('Failed to parse NBS file', file.name, error);
          setImportError(t('music.parseFailed', { name: file.name }));
        }
      }
      setIsImporting(false);
      if (imported.length > 0) {
        setTracks((prev) => [...prev, ...imported]);
        void playTrack(imported[0]);
      }
    },
    [playTrack, t],
  );

  const handleFileInput = (event: ChangeEvent<HTMLInputElement>) => {
    const files = event.target.files ? Array.from(event.target.files) : [];
    event.target.value = '';
    void importFiles(files);
  };

  const handleDragOver = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = (event: DragEvent<HTMLDivElement>) => {
    if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
    setIsDragging(false);
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragging(false);
    const files = event.dataTransfer?.files ? Array.from(event.dataTransfer.files) : [];
    void importFiles(files);
  };

  const getPosition = useCallback(() => playerRef.current?.getPosition() ?? 0, []);

  // Load the bundled demo tracks once.
  useEffect(() => {
    let cancelled = false;

    const load = async () => {
      const results = await Promise.all(
        BUILTIN_TRACKS.map(async (entry) => {
          try {
            const response = await fetch(entry.file);
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            const buffer = await response.arrayBuffer();
            const song = parseNbs(buffer, entry.fallbackTitle);
            const track: Track = {
              id: entry.file,
              source: 'builtin',
              fileName: entry.file.split('/').pop() ?? entry.file,
              song,
            };
            return track;
          } catch (error) {
            console.error(`Failed to load ${entry.file}`, error);
            return null;
          }
        }),
      );

      if (cancelled) return;
      const loaded = results.filter((item): item is Track => item !== null);
      setTracks((prev) => [...loaded, ...prev.filter((track) => track.source === 'local')]);
      setLoadError(loaded.length === 0);
      setLoading(false);

      if (!selectedOnceRef.current && loaded.length > 0) {
        selectedOnceRef.current = true;
        setCurrentId(loaded[0].id);
        setLoop(loaded[0].song.loop.enabled);
      }
    };

    void load();
    return () => {
      cancelled = true;
    };
  }, [reloadToken]);

  // Keep the progress bar in sync while playing.
  useEffect(() => {
    if (!isPlaying) return;
    const timer = window.setInterval(() => {
      const player = playerRef.current;
      if (player) setPosition(player.getPosition());
    }, 100);
    return () => window.clearInterval(timer);
  }, [isPlaying]);

  // Release audio resources when leaving the page.
  useEffect(() => {
    return () => {
      playerRef.current?.destroy();
      playerRef.current = null;
      synthRef.current?.destroy();
      synthRef.current = null;
    };
  }, []);

  const duration = currentTrack?.song.duration ?? 0;
  const displayPosition = Math.min(position, duration);

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px] items-start">
      <section className="rounded-2xl border border-[var(--divider)]/30 bg-[var(--bg)]/80 backdrop-blur-md p-5 sm:p-6">
        <div className="flex items-start justify-between gap-4 mb-4">
          <div className="min-w-0">
            <p className="text-xs font-medium uppercase tracking-wider text-[var(--text-2)] mb-1">
              {t('music.nowPlaying')}
            </p>
            <h2 className="text-xl sm:text-2xl font-bold text-[var(--text-1)] truncate">
              {currentTrack ? currentTrack.song.title : t('music.noTrack')}
            </h2>
            {currentTrack && (
              <p className="text-sm text-[var(--text-2)] mt-1 truncate">
                {[
                  currentTrack.song.author || t('music.unknownAuthor'),
                  currentTrack.song.originalAuthor
                    ? `${t('music.originalAuthor')}: ${currentTrack.song.originalAuthor}`
                    : '',
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
            )}
            {currentTrack?.song.description && (
              <p className="text-xs text-[var(--text-2)] mt-2 line-clamp-2">
                {currentTrack.song.description}
              </p>
            )}
          </div>
          {currentTrack && (
            <div className="hidden sm:flex flex-col items-end gap-1 text-xs text-[var(--text-2)] shrink-0">
              <span>
                {t('music.notes')}: {currentTrack.song.noteCount}
              </span>
              <span>
                {t('music.tempo')}: {currentTrack.song.tempo} tps
              </span>
            </div>
          )}
        </div>

        <NbsVisualizer
          song={currentTrack?.song ?? null}
          isPlaying={isPlaying}
          getPosition={getPosition}
          position={position}
          placeholder={t('music.noTrack')}
        />

        <div className="mt-5">
          <input
            type="range"
            min={0}
            max={Math.max(duration, 0.01)}
            step={0.05}
            value={displayPosition}
            onChange={(event) => handleSeek(Number(event.target.value))}
            disabled={!currentTrack}
            className="w-full accent-[var(--brand)] cursor-pointer disabled:cursor-not-allowed disabled:opacity-50"
            aria-label={t('music.seek')}
          />
          <div className="flex justify-between text-xs tabular-nums text-[var(--text-2)] mt-1">
            <span>{formatTime(displayPosition)}</span>
            <span>{formatTime(duration)}</span>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2 sm:gap-3">
            <button
              type="button"
              onClick={() => handleStep(-1)}
              disabled={tracks.length < 2}
              aria-label={t('music.previous')}
              title={t('music.previous')}
              className="p-2.5 rounded-full text-[var(--text-1)] hover:bg-[var(--bg-alt)] transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <SkipBack size={20} />
            </button>
            <button
              type="button"
              onClick={() => void handlePlayPause()}
              disabled={!currentTrack}
              aria-label={isPlaying ? t('music.pause') : t('music.play')}
              title={isPlaying ? t('music.pause') : t('music.play')}
              className="w-14 h-14 rounded-full bg-[var(--brand)] text-white dark:text-[var(--bg)] flex items-center justify-center hover:opacity-90 active:scale-95 transition-all disabled:opacity-40 disabled:cursor-not-allowed shadow-lg shadow-[var(--brand)]/20"
            >
              {isPlaying ? (
                <Pause size={24} fill="currentColor" />
              ) : (
                <Play size={24} fill="currentColor" className="ml-0.5" />
              )}
            </button>
            <button
              type="button"
              onClick={() => handleStep(1)}
              disabled={tracks.length < 2}
              aria-label={t('music.next')}
              title={t('music.next')}
              className="p-2.5 rounded-full text-[var(--text-1)] hover:bg-[var(--bg-alt)] transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <SkipForward size={20} />
            </button>
            <button
              type="button"
              onClick={handleToggleLoop}
              aria-pressed={loop}
              aria-label={t('music.loop')}
              title={t('music.loop')}
              className={`p-2.5 rounded-full transition-colors ${
                loop
                  ? 'text-[var(--brand)] bg-[var(--bg-alt)]'
                  : 'text-[var(--text-2)] hover:bg-[var(--bg-alt)]'
              }`}
            >
              <Repeat size={18} />
            </button>
          </div>

          <div className="flex items-center gap-2 justify-end sm:w-44">
            <button
              type="button"
              onClick={handleToggleMute}
              aria-label={muted ? t('music.unmute') : t('music.mute')}
              title={muted ? t('music.unmute') : t('music.mute')}
              className="p-2 rounded-full text-[var(--text-2)] hover:text-[var(--brand)] hover:bg-[var(--bg-alt)] transition-colors"
            >
              {muted || volume <= 0 ? <VolumeX size={18} /> : <Volume2 size={18} />}
            </button>
            <input
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={muted ? 0 : volume}
              onChange={(event) => handleVolumeChange(Number(event.target.value))}
              className="w-24 sm:w-28 accent-[var(--brand)] cursor-pointer"
              aria-label={t('music.volume')}
            />
          </div>
        </div>
      </section>

      <aside
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        className={`rounded-2xl border bg-[var(--bg)]/80 backdrop-blur-md p-4 sm:p-5 transition-colors ${
          isDragging
            ? 'border-[var(--brand)] bg-[var(--bg-alt)]/80'
            : 'border-[var(--divider)]/30'
        }`}
      >
        <div className="flex items-center justify-between gap-3 mb-3">
          <h2 className="text-base font-bold text-[var(--text-1)] flex items-center gap-2">
            <ListMusic size={18} className="text-[var(--brand)]" />
            {t('music.playlist')}
          </h2>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={isImporting}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--divider)]/50 text-sm font-medium text-[var(--text-1)] hover:bg-[var(--bg-alt)] transition-colors disabled:opacity-50"
          >
            {isImporting ? <Loader2 size={15} className="animate-spin" /> : <Upload size={15} />}
            {t('music.import')}
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".nbs,application/octet-stream"
            multiple
            className="hidden"
            onChange={handleFileInput}
          />
        </div>

        {importError && (
          <p className="mb-3 flex items-start gap-2 text-xs text-red-600 dark:text-red-400">
            <AlertCircle size={14} className="mt-0.5 shrink-0" />
            <span>{importError}</span>
          </p>
        )}

        {loading && tracks.length === 0 ? (
          <div className="flex items-center justify-center gap-2 text-sm text-[var(--text-2)] py-6">
            <Loader2 size={16} className="animate-spin" />
            {t('music.loading')}
          </div>
        ) : tracks.length === 0 ? (
          <div className="py-6 text-center text-sm text-[var(--text-2)]">
            <p>{loadError ? t('music.loadFailed') : t('music.empty')}</p>
            {loadError && (
              <button
                type="button"
                onClick={() => {
                  setLoading(true);
                  setLoadError(false);
                  setReloadToken((value) => value + 1);
                }}
                className="mt-3 text-sm text-[var(--brand)] hover:underline"
              >
                {t('music.retry')}
              </button>
            )}
          </div>
        ) : (
          <ul className="space-y-1 max-h-[420px] overflow-y-auto pr-1">
            {tracks.map((track, index) => {
              const active = track.id === currentId;
              return (
                <li key={track.id}>
                  <button
                    type="button"
                    onClick={() => handleSelectTrack(track)}
                    className={`w-full flex items-center gap-3 text-left px-3 py-2.5 rounded-xl transition-colors ${
                      active
                        ? 'bg-[var(--bg-alt)] text-[var(--brand)]'
                        : 'text-[var(--text-1)] hover:bg-[var(--bg-alt)]/60'
                    }`}
                  >
                    <span
                      className={`w-8 h-8 shrink-0 rounded-lg flex items-center justify-center text-xs font-semibold ${
                        active
                          ? 'bg-[var(--brand)] text-white dark:text-[var(--bg)]'
                          : 'bg-[var(--bg-alt)] text-[var(--text-2)]'
                      }`}
                    >
                      {active && isPlaying ? <EqualizerBars /> : index + 1}
                    </span>
                    <span className="flex-1 min-w-0">
                      <span className="block truncate text-sm font-medium">
                        {track.song.title}
                      </span>
                      <span className="block truncate text-xs text-[var(--text-2)]">
                        {track.song.author || t('music.unknownAuthor')} ·{' '}
                        {formatTime(track.song.duration)}
                        {track.source === 'local' ? ` · ${t('music.local')}` : ''}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}

        <p className="mt-3 text-xs text-[var(--text-2)] opacity-80">{t('music.importHint')}</p>
      </aside>
    </div>
  );
};

export default MusicPlayer;
