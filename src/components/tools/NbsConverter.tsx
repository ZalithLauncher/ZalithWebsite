import { useCallback, useEffect, useRef, useState } from 'react';
import type { ChangeEvent, DragEvent } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AlertCircle,
  ArrowLeftRight,
  Download,
  FileAudio,
  FileMusic,
  Loader2,
  Upload,
  X,
} from 'lucide-react';
import { parseNbs } from '../../lib/nbs/parser';
import { renderSongToWav, WAV_MAX_DURATION_SECONDS } from '../../lib/nbs/offline';
import { songToMidi } from '../../lib/nbs/midi';
import type { ParsedSong } from '../../lib/nbs/types';

type OutputFormat = 'wav' | 'midi';

interface SelectedFile {
  fileName: string;
  song: ParsedSong;
}

interface ConvertedFile {
  name: string;
  url: string;
  size: number;
  format: OutputFormat;
}

const MAX_FILE_SIZE = 10 * 1024 * 1024;

const formatTime = (seconds: number): string => {
  const safe = Number.isFinite(seconds) && seconds > 0 ? seconds : 0;
  const total = Math.floor(safe);
  const minutes = Math.floor(total / 60);
  const secs = total % 60;
  return `${minutes}:${secs.toString().padStart(2, '0')}`;
};

const formatBytes = (bytes: number): string => {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
};

const sanitizeFileName = (name: string): string => {
  const cleaned = name.replace(/[\\/:*?"<>|]/g, '_').trim();
  return cleaned || 'nbs-song';
};

const NbsConverter = () => {
  const { t } = useTranslation();
  const [selected, setSelected] = useState<SelectedFile | null>(null);
  const [format, setFormat] = useState<OutputFormat>('wav');
  const [error, setError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isConverting, setIsConverting] = useState(false);
  const [progress, setProgress] = useState(0);
  const [result, setResult] = useState<ConvertedFile | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    return () => {
      if (result) URL.revokeObjectURL(result.url);
    };
  }, [result]);

  const handleFiles = useCallback(
    async (files: File[]) => {
      if (files.length === 0) return;
      setError(null);
      const file = files[0];
      if (!/\.nbs$/i.test(file.name)) {
        setError(t('tools.converter.invalidFile', { name: file.name }));
        return;
      }
      if (file.size > MAX_FILE_SIZE) {
        setError(
          t('tools.converter.fileTooLarge', {
            name: file.name,
            size: Math.round(MAX_FILE_SIZE / (1024 * 1024)),
          }),
        );
        return;
      }
      try {
        const buffer = await file.arrayBuffer();
        const song = parseNbs(buffer, file.name.replace(/\.nbs$/i, ''));
        setSelected({ fileName: file.name, song });
        setResult(null);
        setFormat('wav');
      } catch (parseError) {
        console.error('Failed to parse NBS file', file.name, parseError);
        setError(t('tools.converter.parseFailed', { name: file.name }));
      }
    },
    [t],
  );

  const handleFileInput = (event: ChangeEvent<HTMLInputElement>) => {
    const files = event.target.files ? Array.from(event.target.files) : [];
    event.target.value = '';
    void handleFiles(files);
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
    void handleFiles(files);
  };

  const handleRemove = () => {
    setSelected(null);
    setResult(null);
    setError(null);
  };

  const handleConvert = useCallback(async () => {
    if (!selected) return;
    setError(null);
    if (format === 'wav' && selected.song.duration > WAV_MAX_DURATION_SECONDS) {
      setError(
        t('tools.converter.tooLongForWav', {
          minutes: Math.round(WAV_MAX_DURATION_SECONDS / 60),
        }),
      );
      return;
    }
    setIsConverting(true);
    setProgress(0);
    try {
      let blob: Blob;
      let extension: string;
      if (format === 'wav') {
        blob = await renderSongToWav(selected.song, { onProgress: setProgress });
        extension = 'wav';
      } else {
        const data = songToMidi(selected.song);
        blob = new Blob([data], { type: 'audio/midi' });
        extension = 'mid';
      }
      const base = sanitizeFileName(selected.song.title || selected.fileName.replace(/\.nbs$/i, ''));
      const name = `${base}.${extension}`;
      const url = URL.createObjectURL(blob);
      setResult({ name, url, size: blob.size, format });
    } catch (conversionError) {
      console.error('NBS conversion failed', conversionError);
      setError(t('tools.converter.failed'));
    } finally {
      setIsConverting(false);
    }
  }, [format, selected, t]);

  const wavTooLong = Boolean(selected && format === 'wav' && selected.song.duration > WAV_MAX_DURATION_SECONDS);
  const usedInstrumentCount = selected
    ? new Set(selected.song.notes.map((note) => note.instrument)).size
    : 0;

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px] items-start">
      <section className="rounded-2xl border border-[var(--divider)]/30 bg-[var(--bg)]/80 backdrop-blur-md p-5 sm:p-6">
        <div className="mb-4">
          <h2 className="text-xl sm:text-2xl font-bold text-[var(--text-1)]">
            {t('tools.converter.title')}
          </h2>
          <p className="text-sm text-[var(--text-2)] mt-1">{t('tools.converter.subtitle')}</p>
        </div>

        <input
          ref={inputRef}
          type="file"
          accept=".nbs,application/octet-stream"
          className="hidden"
          onChange={handleFileInput}
        />

        {!selected ? (
          <div
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
            className={`rounded-xl border border-dashed p-8 text-center transition-colors ${
              isDragging
                ? 'border-[var(--brand)] bg-[var(--bg-alt)]/70'
                : 'border-[var(--divider)]/60 bg-[var(--bg-alt)]/30'
            }`}
          >
            <Upload size={28} className="mx-auto text-[var(--brand)] mb-3" />
            <p className="text-sm font-medium text-[var(--text-1)]">
              {t('tools.converter.dropTitle')}
            </p>
            <p className="text-xs text-[var(--text-2)] mt-1">
              {t('tools.converter.dropHint', { size: MAX_FILE_SIZE / (1024 * 1024) })}
            </p>
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              className="mt-4 inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-[var(--divider)]/50 text-sm font-medium text-[var(--text-1)] hover:bg-[var(--bg-alt)] transition-colors"
            >
              <Upload size={16} />
              {t('tools.converter.chooseFile')}
            </button>
          </div>
        ) : (
          <>
            <div className="rounded-xl border border-[var(--divider)]/30 bg-[var(--bg-alt)]/40 p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-base font-bold text-[var(--text-1)] truncate">
                    {selected.song.title}
                  </p>
                  <p className="text-xs text-[var(--text-2)] mt-1 truncate">
                    {selected.fileName} · {formatTime(selected.song.duration)}
                  </p>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => inputRef.current?.click()}
                    className="p-2 rounded-lg text-[var(--text-2)] hover:text-[var(--brand)] hover:bg-[var(--bg-alt)] transition-colors"
                    title={t('tools.converter.changeFile')}
                    aria-label={t('tools.converter.changeFile')}
                  >
                    <Upload size={16} />
                  </button>
                  <button
                    type="button"
                    onClick={handleRemove}
                    className="p-2 rounded-lg text-[var(--text-2)] hover:text-[var(--brand)] hover:bg-[var(--bg-alt)] transition-colors"
                    title={t('tools.converter.removeFile')}
                    aria-label={t('tools.converter.removeFile')}
                  >
                    <X size={16} />
                  </button>
                </div>
              </div>
              {selected.song.description && (
                <p className="text-xs text-[var(--text-2)] mt-2 line-clamp-2">
                  {selected.song.description}
                </p>
              )}
              <dl className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-4 text-xs">
                <div>
                  <dt className="text-[var(--text-2)]">{t('tools.converter.notesLabel')}</dt>
                  <dd className="font-medium text-[var(--text-1)] mt-0.5">
                    {selected.song.noteCount}
                  </dd>
                </div>
                <div>
                  <dt className="text-[var(--text-2)]">{t('tools.converter.tempoLabel')}</dt>
                  <dd className="font-medium text-[var(--text-1)] mt-0.5">
                    {selected.song.tempo} tps
                  </dd>
                </div>
                <div>
                  <dt className="text-[var(--text-2)]">{t('tools.converter.layersLabel')}</dt>
                  <dd className="font-medium text-[var(--text-1)] mt-0.5">
                    {selected.song.layerCount}
                  </dd>
                </div>
                <div>
                  <dt className="text-[var(--text-2)]">
                    {t('tools.converter.instrumentsLabel')}
                  </dt>
                  <dd className="font-medium text-[var(--text-1)] mt-0.5">
                    {usedInstrumentCount}
                  </dd>
                </div>
              </dl>
            </div>

            <div className="mt-5">
              <h3 className="text-sm font-bold text-[var(--text-1)] mb-2">
                {t('tools.converter.outputFormat')}
              </h3>
              <div className="grid sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setFormat('wav');
                    setResult(null);
                  }}
                  aria-pressed={format === 'wav'}
                  className={`text-left rounded-xl border p-4 transition-colors ${
                    format === 'wav'
                      ? 'border-[var(--brand)] bg-[var(--bg-alt)]/70'
                      : 'border-[var(--divider)]/40 hover:bg-[var(--bg-alt)]/40'
                  }`}
                >
                  <span className="flex items-center gap-2 text-sm font-bold text-[var(--text-1)]">
                    <FileAudio size={18} className="text-[var(--brand)]" />
                    {t('tools.converter.wav.title')}
                  </span>
                  <span className="block text-xs text-[var(--text-2)] mt-2 leading-relaxed">
                    {t('tools.converter.wav.desc')}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setFormat('midi');
                    setResult(null);
                  }}
                  aria-pressed={format === 'midi'}
                  className={`text-left rounded-xl border p-4 transition-colors ${
                    format === 'midi'
                      ? 'border-[var(--brand)] bg-[var(--bg-alt)]/70'
                      : 'border-[var(--divider)]/40 hover:bg-[var(--bg-alt)]/40'
                  }`}
                >
                  <span className="flex items-center gap-2 text-sm font-bold text-[var(--text-1)]">
                    <FileMusic size={18} className="text-[var(--brand)]" />
                    {t('tools.converter.midi.title')}
                  </span>
                  <span className="block text-xs text-[var(--text-2)] mt-2 leading-relaxed">
                    {t('tools.converter.midi.desc')}
                  </span>
                </button>
              </div>
            </div>

            {wavTooLong && (
              <p className="mt-3 flex items-start gap-2 text-xs text-amber-600 dark:text-amber-400">
                <AlertCircle size={14} className="mt-0.5 shrink-0" />
                <span>
                  {t('tools.converter.tooLongForWav', {
                    minutes: Math.round(WAV_MAX_DURATION_SECONDS / 60),
                  })}
                </span>
              </p>
            )}

            <div className="mt-5 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => void handleConvert()}
                disabled={isConverting || wavTooLong}
                className="btn-primary inline-flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {isConverting ? (
                  <Loader2 size={18} className="animate-spin" />
                ) : (
                  <ArrowLeftRight size={18} />
                )}
                {isConverting ? t('tools.converter.converting') : t('tools.converter.convert')}
              </button>
              {isConverting && format === 'wav' && (
                <span className="text-xs text-[var(--text-2)]">
                  {t('tools.converter.rendering')} {Math.round(progress * 100)}%
                </span>
              )}
            </div>

            {isConverting && format === 'wav' && (
              <div className="mt-3 h-1.5 w-full rounded-full bg-[var(--bg-alt)] overflow-hidden">
                <div
                  className="h-full rounded-full bg-[var(--brand)] transition-[width] duration-150"
                  style={{ width: `${Math.round(progress * 100)}%` }}
                />
              </div>
            )}

            {result && (
              <div className="mt-5 rounded-xl border border-[var(--brand)]/30 bg-[var(--bg-alt)]/60 p-4">
                <p className="text-sm font-bold text-[var(--text-1)]">
                  {t('tools.converter.result')}
                </p>
                <p className="text-xs text-[var(--text-2)] mt-1 break-all">
                  {result.name} · {formatBytes(result.size)}
                </p>
                <a
                  href={result.url}
                  download={result.name}
                  className="mt-3 inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[var(--brand)] text-white dark:text-[var(--bg)] text-sm font-medium hover:opacity-90 transition-opacity"
                >
                  <Download size={16} />
                  {t('tools.converter.download')}
                </a>
              </div>
            )}
          </>
        )}

        {error && (
          <p className="mt-4 flex items-start gap-2 text-sm text-red-600 dark:text-red-400">
            <AlertCircle size={16} className="mt-0.5 shrink-0" />
            <span>{error}</span>
          </p>
        )}
      </section>

      <aside className="rounded-2xl border border-[var(--divider)]/30 bg-[var(--bg)]/80 backdrop-blur-md p-4 sm:p-5">
        <h2 className="text-base font-bold text-[var(--text-1)] mb-3">
          {t('tools.converter.aboutTitle')}
        </h2>
        <ul className="space-y-2 text-sm text-[var(--text-2)] leading-relaxed list-disc pl-5">
          <li>{t('tools.converter.about1')}</li>
          <li>{t('tools.converter.about2')}</li>
          <li>{t('tools.converter.about3')}</li>
          <li>{t('tools.converter.about4')}</li>
        </ul>
      </aside>
    </div>
  );
};

export default NbsConverter;
